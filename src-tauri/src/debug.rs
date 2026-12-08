// delcc-app/src-tauri/src/debug.rs
// pass #106 (HIGH-1, He: "Step-by-step execution?"): step-by-step execution for C/C++,
// driven by gdb's machine interface. Shift+Run compiles the draft with `-g -O0` (the SAME
// allowlisted compiler the run uses — see cph.rs debug_start), spawns
// `gdb --quiet --interpreter=mi2`, breaks on main, and serves step/into/continue
// snapshots: current line, locals, and whatever the program has flushed to its stdout
// file so far.
//
// Probed on the dev box (2026-10-31): gdb 14.2 (Strawberry) handles
// `run < "in.txt" > "out.txt"` through -interpreter-exec console — real stdin flows in,
// stdout lands in a file we can poll while stopped. MinGW's ancient gdb 7.6.1 passes args
// VERBATIM (no redirection; the inferior sees EOF) — so find_gdb gates candidates at
// major version >= 8 and says honestly what it found when nothing qualifies.
//
// Posture: the debugger only ever executes a binary WE just compiled through the
// #78 allowlist (same blast radius as cph_run). gdb itself is chosen Rust-side from the
// compiler's sibling directory or PATH — never from the webview. The whole gdb tree runs
// under a KILL_ON_JOB_CLOSE Job Object, so an orphaned session dies with delcc.

use std::collections::VecDeque;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{ChildStdin, Stdio};
use crate::process::ManagedChild as Child;
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Serialize;

const STEP_TIMEOUT: Duration = Duration::from_secs(30);
const OUTPUT_SNAPSHOT_CAP: usize = 64 * 1024;
const LOCALS_JSON_CAP: usize = 64 * 1024;

// ---------- MI parsing (unit-tested against real probe records) ----------

#[derive(Debug, Clone, PartialEq)]
pub enum MiVal {
    Str(String),
    Tup(Vec<(String, MiVal)>),
    Lst(Vec<MiVal>),
}

impl MiVal {
    pub fn get(&self, key: &str) -> Option<&MiVal> {
        match self {
            MiVal::Tup(pairs) => pairs.iter().find(|(k, _)| k == key).map(|(_, v)| v),
            _ => None,
        }
    }
    pub fn as_str(&self) -> Option<&str> {
        match self {
            MiVal::Str(s) => Some(s),
            _ => None,
        }
    }
    pub fn as_list(&self) -> Option<&[MiVal]> {
        match self {
            MiVal::Lst(items) => Some(items),
            _ => None,
        }
    }
}

struct MiParser<'a> {
    chars: Vec<char>,
    pos: usize,
    _src: &'a str,
}

// MI records arrive from a child debugger, so cap nesting before building MiVal.
// The same bound also caps recursive destruction of the resulting owned tree.
const MI_MAX_DEPTH: usize = 32;

impl<'a> MiParser<'a> {
    fn new(src: &'a str) -> Self {
        MiParser { chars: src.chars().collect(), pos: 0, _src: src }
    }
    fn peek(&self) -> Option<char> {
        self.chars.get(self.pos).copied()
    }
    fn value(&mut self, depth: usize) -> Option<MiVal> {
        if depth > MI_MAX_DEPTH {
            return None;
        }
        match self.peek()? {
            '"' => self.string().map(MiVal::Str),
            '{' => self.tuple(depth),
            '[' => self.list(depth),
            _ => None,
        }
    }
    fn string(&mut self) -> Option<String> {
        if self.peek()? != '"' {
            return None;
        }
        self.pos += 1;
        let mut out = String::new();
        loop {
            let c = self.chars.get(self.pos).copied()?;
            self.pos += 1;
            match c {
                '"' => return Some(out),
                '\\' => {
                    let e = self.chars.get(self.pos).copied()?;
                    self.pos += 1;
                    out.push(match e {
                        'n' => '\n',
                        'r' => '\r',
                        't' => '\t',
                        other => other, // \" \\ and everything else unescapes to itself
                    });
                }
                other => out.push(other),
            }
        }
    }
    fn ident(&mut self) -> Option<String> {
        let start = self.pos;
        while let Some(c) = self.peek() {
            if c.is_ascii_alphanumeric() || c == '_' || c == '-' || c == '.' {
                self.pos += 1;
            } else {
                break;
            }
        }
        if self.pos == start {
            return None;
        }
        Some(self.chars[start..self.pos].iter().collect())
    }
    fn tuple(&mut self, depth: usize) -> Option<MiVal> {
        if self.peek()? != '{' {
            return None;
        }
        self.pos += 1;
        let mut pairs = Vec::new();
        if self.peek() == Some('}') {
            self.pos += 1;
            return Some(MiVal::Tup(pairs));
        }
        loop {
            let key = self.ident()?;
            if self.peek()? != '=' {
                return None;
            }
            self.pos += 1;
            let val = self.value(depth + 1)?;
            pairs.push((key, val));
            match self.peek()? {
                ',' => {
                    self.pos += 1;
                }
                '}' => {
                    self.pos += 1;
                    return Some(MiVal::Tup(pairs));
                }
                _ => return None,
            }
        }
    }
    fn list(&mut self, depth: usize) -> Option<MiVal> {
        if self.peek()? != '[' {
            return None;
        }
        self.pos += 1;
        let mut items = Vec::new();
        if self.peek() == Some(']') {
            self.pos += 1;
            return Some(MiVal::Lst(items));
        }
        loop {
            items.push(self.value(depth + 1)?);
            match self.peek()? {
                ',' => {
                    self.pos += 1;
                }
                ']' => {
                    self.pos += 1;
                    return Some(MiVal::Lst(items));
                }
                _ => return None,
            }
        }
    }
}

/// Parses the value part of an MI record (everything after `*stopped,` / `^done,`): a
/// bare comma-separated pair list (no braces), or a single string/tuple/list value.
pub fn parse_mi(src: &str) -> Option<MiVal> {
    let mut p = MiParser::new(src);
    let first = match p.peek() {
        Some('{') | Some('[') | Some('"') => p.value(0)?,
        _ => {
            let mut pairs: Vec<(String, MiVal)> = Vec::new();
            loop {
                let key = p.ident()?;
                if p.peek()? != '=' {
                    return None;
                }
                p.pos += 1;
                let val = p.value(0)?;
                pairs.push((key, val));
                if p.peek() == Some(',') {
                    p.pos += 1;
                } else {
                    break;
                }
            }
            MiVal::Tup(pairs)
        }
    };
    if p.pos != p.chars.len() {
        return None;
    }
    Some(first)
}

/// `GNU gdb (GDB) 7.6.1` -> 7 · `... built by Brecht Sanders, r8) 14.2` -> 14 · junk -> None.
pub fn parse_gdb_version(first_line: &str) -> Option<(u32, String)> {
    let last = first_line.split_whitespace().last()?;
    let mut parts = last.split('.');
    let major = parts.next()?.parse::<u32>().ok()?;
    Some((major, last.to_string()))
}

/// The console `run` with file redirection — the mechanism probed to work on gdb >= 8 on
/// Windows (paths are absolute, forward-slashed, and quoted: app temp dirs contain spaces).
pub fn build_run_command(input: &Path, output: &Path) -> String {
    let inp = input.to_string_lossy().replace('\\', "/");
    let outp = output.to_string_lossy().replace('\\', "/");
    format!("run < \"{inp}\" > \"{outp}\"")
}

/// pass #129 (attack-surface A3 symmetry): candidates carry a trust class — sibling-of-
/// compiler vs PATH-derived — and pass #142 (wave-8 W8-06) closes the consent-boundary
/// disagreement the wave-8 audit found: sibling candidates are auto-trusted ONLY when
/// the COMPILER itself is a trusted installation (detected without any consent — the
/// `trusted_detect` class in cph.rs). The sibling of a confirmed planted candidate or
/// of a Settings override was never named by the user's action, so it rides the same
/// confirm-once consent gate as every PATH-derived candidate BEFORE its `--version` may
/// execute. PATH-derived candidates are always the UNTRUSTED class: same-user-writable,
/// and the version gate alone admits any binary that prints a plausible number. A bare
/// compiler name has no real sibling directory (parent is ""), and a CWD-relative
/// "gdb.exe" is not the toolchain's own gdb — skipped rather than probed.
fn find_gdb_candidates(compiler: &str) -> Vec<(PathBuf, bool)> {
    let mut out = Vec::new();
    // sibling first: the toolchain's own gdb understands its own binaries
    if let Some(dir) = Path::new(compiler).parent() {
        if !dir.as_os_str().is_empty() {
            out.push((dir.join("gdb.exe"), true));
            out.push((dir.join("gdb"), true));
        }
    }
    if let Some(paths) = std::env::var_os("PATH") {
        for p in std::env::split_paths(&paths) {
            if p.as_os_str().is_empty() {
                continue;
            }
            out.push((p.join("gdb.exe"), false));
            out.push((p.join("gdb"), false));
        }
    }
    out
}

/// Sibling-of-compiler first, then PATH; both gated at gdb >= 8 (7.6.1 verified broken:
/// no file redirection). A sibling candidate is auto-trusted only when the compiler
/// itself is a trusted installation (`compiler_trusted` — pass #142, wave-8 W8-06);
/// otherwise it rides the same confirm-once consent gate as the PATH class, BEFORE the
/// version probe — probing is an execution. The probe itself runs deadlined and capped
/// (pass #142, wave-8 W8-07). Returns (path, version string) or an honest error naming
/// what was probed and what was refused.
pub(crate) fn find_gdb(compiler: &str, compiler_trusted: bool, cancel: &std::sync::atomic::AtomicBool, consent: &dyn Fn(&str, &std::sync::atomic::AtomicBool) -> crate::cph::DebuggerConsent) -> Result<(PathBuf, String), String> {
    find_gdb_from_candidates(find_gdb_candidates(compiler),compiler_trusted,cancel,consent,&|path|crate::cph::probe_with_limit(path,&["--version"],crate::cph::PROBE_TIMEOUT,crate::cph::PROBE_CAP))
}
fn find_gdb_from_candidates(candidates:Vec<(PathBuf,bool)>,compiler_trusted:bool,cancel:&std::sync::atomic::AtomicBool,consent:&dyn Fn(&str, &std::sync::atomic::AtomicBool)->crate::cph::DebuggerConsent,probe:&dyn Fn(&str)->Option<(bool,String)>)->Result<(PathBuf,String),String> {
    let mut probed: Vec<String> = Vec::new();
    for (cand, sibling) in candidates {
        if cancel.load(std::sync::atomic::Ordering::SeqCst) { return Err("debug start was cancelled".into()); }
        if !cand.is_file() {
            continue;
        }
        let path_str = cand.to_string_lossy().to_string();
        let trusted = sibling && compiler_trusted;
        if !trusted {
            let decision = consent(&path_str, cancel);
            if cancel.load(std::sync::atomic::Ordering::SeqCst) { return Err("debug start was cancelled".into()); }
            match decision {
                crate::cph::DebuggerConsent::Approved => {}
                crate::cph::DebuggerConsent::Refused => {
                    probed.push(format!("{path_str} (refused by the user)"));
                    continue;
                }
                crate::cph::DebuggerConsent::Cancelled => return Err("debug start was cancelled".into()),
                crate::cph::DebuggerConsent::Unavailable => return Err("debugger consent dialog could not be opened".into()),
            }
        }
        if cancel.load(std::sync::atomic::Ordering::SeqCst) { return Err("debug start was cancelled".into()); }
        // pass #142 (wave-8 W8-07): the probe rides the shared deadline+cap runner — a
        // hung gdb can no longer pin the debug start, a flooding one cannot balloon
        // memory. Success required (probe_one's doctrine — #141).
        let Some((ok, combined)) = probe(&path_str) else {
            probed.push(format!("{path_str} (spawn failed)"));
            continue;
        };
        if cancel.load(std::sync::atomic::Ordering::SeqCst) { return Err("debug start was cancelled".into()); }
        if !ok {
            probed.push(format!("{} (probe exited nonzero)", cand.display()));
            continue;
        }
        let first = combined.lines().next().unwrap_or("").to_string();
        match parse_gdb_version(&first) {
            Some((major, ver)) if major >= 8 => return Ok((cand, ver)),
            Some((_major, ver)) => probed.push(format!("{} (gdb {ver}, needs >= 8)", cand.display())),
            None => probed.push(format!("{} (unrecognized version line)", cand.display())),
        }
    }
    Err(if probed.is_empty() {
        "no gdb found next to the compiler or on PATH — step-by-step needs gdb 8+ (the compiled family)".into()
    } else {
        format!("step-by-step needs gdb 8+; probed: {}", probed.join("; "))
    })
}

// ---------- session ----------

#[derive(Serialize)]
pub struct DebugLocal {
    pub name: String,
    pub kind: String,
    pub value: String,
}

#[derive(Serialize)]
pub struct DebugSnapshot {
    pub line: Option<u32>,
    pub function: Option<String>,
    pub locals: Vec<DebugLocal>,
    pub locals_truncated: bool,
    pub output: String,
    pub output_truncated: bool,
    pub exited: bool,
    pub exit_code: Option<i32>,
    /// pass #164 (wave-11 W11-L06): the output watcher killed the tree on the 32 MiB
    /// cap. Without this the disconnect read as an ordinary exit with an unknown code
    /// and the UI substituted zero — overflow could look like SUCCESS. Honest flag,
    /// surfaced verbatim; the gdb lane never sets it (serde default keeps the
    /// constructor sites compatible).
    #[serde(default)]
    pub overflow: bool,
}

enum LineKind {
    /// token, class ("done"/"error"/"running"), value part. The token PRECEDES the '^'
    /// when present (`12^done,...`); tokenless records start at '^' (`^running`).
    Result(Option<i32>, String, String),
    Event(String), // *stopped,...
    Other,         // =notify ~console &log (gdb)
    Eof,
}

fn classify(raw: &str) -> LineKind {
    // split off an optional leading numeric token before the '^'
    let (token, body) = match raw.find('^') {
        Some(0) => (None, &raw[1..]),
        Some(i) if raw[..i].chars().all(|c| c.is_ascii_digit()) => {
            (raw[..i].parse::<i32>().ok(), &raw[i + 1..])
        }
        _ => {
            return if raw.starts_with('*') {
                LineKind::Event(raw.to_string())
            } else {
                LineKind::Other
            }
        }
    };
    let (class, values) = match body.find(',') {
        Some(i) => (body[..i].to_string(), body[i + 1..].to_string()),
        None => (body.to_string(), String::new()),
    };
    LineKind::Result(token, class, values)
}

struct ReaderLine(LineKind);

// pass #142 (wave-8 W8-08): the inferior's stdout is redirected to a session file that
// the 64 KiB snapshot cap bounds for READING only — `continue` past an infinite print
// loop used to grow that file until the user stopped the session. A watcher thread
// stats the file every 500 ms; past DEBUG_OUTPUT_FILE_CAP it kills the ENGINE TREE
// (taskkill /T reaches gdb + the inferior through the external pid — no shared handles
// with the session thread) and raises a flag the wait paths turn into an honest error.
const DEBUG_OUTPUT_FILE_CAP: u64 = 32 * 1024 * 1024;
// pass #156 (wave-11 W11-10): the per-session gdb event-record ceiling (drop-oldest)
const DEBUG_EVENTS_CAP: usize = 512;
const OUTPUT_WATCH_INTERVAL: Duration = Duration::from_millis(500);
// pass #145 (wave-9 W9-01): how long a missing output file means "the inferior has
// not started yet" instead of "the session is gone". The gdb lane pre-creates the
// file, so this is a never-case in practice — the belt to that brace.
const OUTPUT_WATCH_GRACE: Duration = Duration::from_secs(10);

fn spawn_output_watcher(out_path: PathBuf, engine_pid: u32, overflow: std::sync::Arc<std::sync::atomic::AtomicBool>, shutdown: std::sync::Arc<std::sync::atomic::AtomicBool>, terminate:Box<dyn Fn()->bool+Send>) {
    use std::sync::atomic::Ordering;
    std::thread::spawn(move || {
        let _=engine_pid;
        let started = std::time::Instant::now();
        while !shutdown.load(Ordering::SeqCst) {
            std::thread::sleep(OUTPUT_WATCH_INTERVAL);
            if shutdown.load(Ordering::SeqCst) {
                break;
            }
            match std::fs::metadata(&out_path) {
                Ok(m) => {
                    if m.len() > DEBUG_OUTPUT_FILE_CAP {
                        overflow.store(true, Ordering::SeqCst);
                        // SW-N3 (the wave-16 adjudication): kill_tree's taskkill can
                        // fail (the launch or the status) — the watcher RETRIES on
                        // the next interval instead of retiring with the tree alive.
                        // The success breaks the loop; the failure keeps watching
                        // until the session ends or the kill lands.
                        if terminate() {
                            break;
                        }
                    }
                }
                // pass #145 (W9-01): a NotFound inside the grace window is "the inferior
                // has not started yet" — the gdb lane's stdout.txt only appears when
                // `run … > stdout.txt` executes, and a slow gdb boot used to retire the
                // watcher before that (the 32 MiB guard silently disarmed for the whole
                // session). After the grace, any error means the session dir is gone —
                // the watcher retires.
                Err(e) if e.kind() == std::io::ErrorKind::NotFound && started.elapsed() < OUTPUT_WATCH_GRACE => {}
                // the session dir is gone — the session ended, the watcher retires
                Err(_) => break,
            }
        }
    });
}

// pass #142 (wave-8 W8-09): a thin wrapper that keeps the in-flight count of the
// unbounded std channel — the reader thread uses it for backpressure (stops reading,
// letting the OS pipe bound the producer) and never lets delcc-side memory grow with
// what a broken engine streams. The count is approximate (a gauge, not a contract).
struct BoundedRecv<T> {
    rx: Receiver<T>,
    pending: std::sync::Arc<std::sync::atomic::AtomicUsize>,
}

impl<T> BoundedRecv<T> {}

// pass #142 (W8-09): BufReader::lines() allocated the COMPLETE line before any cap — a
// single newline-less flood line ballooned the reader. Reads one line capped at `cap`
// bytes; overflow past the cap is DRAINED (protocol lines we care about are short and
// newline-terminated — a truncated junk line just fails to parse). None = clean EOF.
fn read_line_capped(reader: &mut impl BufRead, cap: usize) -> std::io::Result<Option<String>> {
    let mut out: Vec<u8> = Vec::new();
    let mut saw_any = false;
    loop {
        let available = match reader.fill_buf() {
            Ok(b) => b,
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(e) => return Err(e),
        };
        if available.is_empty() {
            break;
        }
        saw_any = true;
        match available.iter().position(|&b| b == b'\n') {
            Some(pos) => {
                let take = &available[..pos];
                let room = cap.saturating_sub(out.len());
                out.extend_from_slice(&take[..take.len().min(room)]);
                reader.consume(pos + 1);
                break;
            }
            None => {
                let room = cap.saturating_sub(out.len());
                let n = available.len();
                out.extend_from_slice(&available[..n.min(room)]);
                reader.consume(n);
            }
        }
    }
    if !saw_any {
        return Ok(None);
    }
    Ok(Some(String::from_utf8_lossy(&out).into_owned()))
}

const LINE_CAP: usize = 256 * 1024;
const CHANNEL_HIGH_WATER: usize = 1024;

pub struct Session {
    child: Child,
    stdin: Option<ChildStdin>,
    rx: BoundedRecv<ReaderLine>,
    out_path: PathBuf,
    seq: i32,
    events: VecDeque<String>, // pass #156: bounded at DEBUG_EVENTS_CAP, drop-oldest
    overflow: std::sync::Arc<std::sync::atomic::AtomicBool>,
    watcher_stop: std::sync::Arc<std::sync::atomic::AtomicBool>,
    cancel: std::sync::Arc<std::sync::atomic::AtomicBool>,
    shutdown_done: bool,
    #[cfg(windows)]
    _job: Option<crate::cph::job::Job>,
    /// Held for the whole session: while you debug, cph_run/cph_compile stay refused
    /// ("a local run is already in progress") — one compiler/Job slot, one truth.
    _guard: crate::cph::JobGuard,
}

impl Session {
    fn shutdown(&mut self)->Result<(),String> {
        if self.shutdown_done { return Ok(()); }
        self.shutdown_done=true;
        self.cancel.store(true,std::sync::atomic::Ordering::SeqCst);
        self.watcher_stop.store(true,std::sync::atomic::Ordering::SeqCst);
        #[cfg(windows)] if let Some(job)=self._job.take() { let _=job.terminate(); drop(job); }
        #[cfg(not(windows))] crate::cph::kill_tree(self.child.id());
        self.child.terminate_and_wait().map(|_|()).map_err(|e|format!("debug termination: {e}"))
    }
}
impl Drop for Session { fn drop(&mut self) { if let Err(e)=self.shutdown() { eprintln!("delcc: {e}"); } } }

/// One session slot, either engine. Dispatch lives in step()/stop_session().
enum Engine {
    Gdb(Session),
    Pdb(PdbSession),
}


static SESSION: Mutex<Option<Engine>> = Mutex::new(None);

#[cfg(all(test, windows))]
pub(crate) fn session_observation_for_test() -> Option<(u32, PathBuf)> {
    let slot = SESSION.lock().unwrap();
    slot.as_ref().map(|engine| match engine {
        Engine::Gdb(s) => (s.child.id(), s.out_path.parent().unwrap().to_path_buf()),
        Engine::Pdb(s) => (s.child.id(), s.out_path.parent().unwrap().to_path_buf()),
    })
}

const RECV_SLICE: Duration = Duration::from_millis(100);

enum RecvOutcome<T> {
    Got(T),
    TimedOut,
    Disconnected,
    Interrupted,
}

impl<T> BoundedRecv<T> {
    fn recv_sliced(&self, deadline: Instant, interrupt: &std::sync::atomic::AtomicBool) -> RecvOutcome<T> {
        use std::sync::atomic::Ordering;
        loop {
            if interrupt.load(Ordering::SeqCst) {
                return RecvOutcome::Interrupted;
            }
            let now = Instant::now();
            if now >= deadline {
                return RecvOutcome::TimedOut;
            }
            match self.rx.recv_timeout((deadline - now).min(RECV_SLICE)) {
                Ok(v) => {
                    if self.pending.load(Ordering::SeqCst) > 0 {
                        self.pending.fetch_sub(1, Ordering::SeqCst);
                    }
                    return RecvOutcome::Got(v);
                }
                Err(RecvTimeoutError::Timeout) => continue,
                Err(RecvTimeoutError::Disconnected) => return RecvOutcome::Disconnected,
            }
        }
    }
}

/// Polite shutdown per engine, then Drop cleans up.
/// Used by debug_stop, by debug_start's self-heal, and by the app's own job slot rules.
pub fn stop_session(request:Option<&str>) -> Result<bool,String> {
    let mut slot=SESSION.lock().map_err(|_| "debug session lock poisoned")?;
    let matches=slot.as_ref().is_some_and(|engine| match engine { Engine::Gdb(s)=>s._guard.matches_request(request), Engine::Pdb(s)=>s._guard.matches_request(request) });
    if !matches { return Ok(false); }
    let mut engine=slot.take().expect("matched session");
    match &mut engine { Engine::Gdb(s)=>s.shutdown()?, Engine::Pdb(s)=>s.shutdown()? }
    Ok(true)
}

fn mi_exit(record:&str)->(bool,Option<i32>) {
    let value=parse_mi(record);
    let reason=value.as_ref().and_then(|v|v.get("reason")).and_then(MiVal::as_str);
    match reason {
        Some("exited-normally")=>(true,Some(0)),
        Some("exited-signalled")=>(true,Some(-1)),
        Some("exited")=>{
            let code=value.as_ref().and_then(|v|v.get("exit-code")).and_then(MiVal::as_str)
                .and_then(|s| if s.starts_with('0') && s.len()>1 { i32::from_str_radix(s,8).ok() } else { s.parse().ok() });
            (true,code)
        },
        _=>(false,None),
    }
}

fn decode_output(bytes:&[u8], truncated:bool)->String {
    let mut end=bytes.len();
    if truncated {
        // Only trim an incomplete final code point; genuine invalid bytes retain
        // the same lossy decoding policy as program output elsewhere.
        let start=end.saturating_sub(4);
        for i in (start..end).rev() {
            if bytes[i] & 0xc0 != 0x80 {
                let width=match bytes[i] { 0xc2..=0xdf=>2, 0xe0..=0xef=>3, 0xf0..=0xf4=>4, _=>1 };
                if end-i<width && bytes[i+1..].iter().all(|b| b & 0xc0==0x80) { end=i; }
                break;
            }
        }
    }
    String::from_utf8_lossy(&bytes[..end]).into_owned()
}

impl Session {
    fn send(&mut self, cmd: &str) -> Result<(), String> {
        let stdin = self.stdin.as_mut().ok_or("gdb stdin closed")?;
        writeln!(stdin, "{cmd}").map_err(|e| format!("gdb write: {e}"))?;
        stdin.flush().map_err(|e| format!("gdb flush: {e}"))
    }

    /// pass #142 (W8-08): the engine-tree death is either "gdb exited unexpectedly" or —
    /// when the output watcher killed it — the honest overflow verdict.
    fn engine_death(&self) -> String {
        use std::sync::atomic::Ordering;
        if self.overflow.load(Ordering::SeqCst) {
            "the program's output overflowed the 32 MiB session cap — the session was stopped".into()
        } else {
            "gdb exited unexpectedly".into()
        }
    }

    /// The wait-timeout error, also overridden by an overflow verdict (a flooded
    /// session reports WHY instead of a generic timeout).
    fn wait_err(&self, default: &'static str) -> String {
        use std::sync::atomic::Ordering;
        if self.overflow.load(Ordering::SeqCst) {
            self.engine_death()
        } else {
            default.into()
        }
    }

    fn next_seq(&mut self) -> i32 {
        self.seq += 1;
        self.seq
    }

    /// Sends a tokenized command and waits for its result record. Events seen on the way
    /// are queued (the *stopped after an -exec-* is consumed by wait_stopped).
    fn transact(&mut self, cmd: &str, timeout: Duration) -> Result<String, String> {
        let tok = self.next_seq();
        self.send(&format!("{tok}{cmd}"))?;
        let deadline = Instant::now() + timeout;
        loop {
            match self.rx.recv_sliced(deadline, &self.cancel) {
                RecvOutcome::Got(ReaderLine(LineKind::Result(Some(t), class, values))) if t == tok => {
                    if class == "error" {
                        return Err(format!("gdb: {values}"));
                    }
                    return Ok(values);
                }
                RecvOutcome::Got(ReaderLine(LineKind::Result(_, _, _))) => {} // stale/async record — skip
                RecvOutcome::Got(ReaderLine(LineKind::Event(raw))) => {
                    // pass #156 (wave-11 W11-10): bound the event queue — transact()
                    // drains records into it with no other limit, so a malfunctioning
                    // approved debugger could grow host memory through any transaction.
                    // 512 records, drop-oldest: ops consume FIFO and only need recent
                    // events to find the next *stopped.
                    if self.events.len() >= DEBUG_EVENTS_CAP {
                        self.events.pop_front();
                    }
                    self.events.push_back(raw);
                }
                RecvOutcome::Got(ReaderLine(LineKind::Other)) => {}
                RecvOutcome::Got(ReaderLine(LineKind::Eof)) => return Err(self.engine_death()),
                RecvOutcome::TimedOut => {
                    return Err(self.wait_err("gdb did not answer in time — Stop the session and retry"))
                }
                RecvOutcome::Disconnected => return Err(self.engine_death()),
                RecvOutcome::Interrupted => return Err("the step was interrupted by Stop".into()),
            }
        }
    }

    /// Consumes events until the next *stopped (or the program exits). Ops are strictly
    /// sequential from the UI — buttons disable while a step is in flight — so the first
    /// *stopped after the exec is the answer.
    fn wait_stopped(&mut self, timeout: Duration) -> Result<String, String> {
        let deadline = Instant::now() + timeout;
        loop {
            // pass #163 (wave-12 W12-19): drain the queue to the next *stopped, not the
            // first record of any kind. transact() queues EVERY async event it sees before
            // the result token (=thread-created, =library-loaded, *running, …); returning
            // the first one handed snapshot() a non-stop record it parsed as a stop — the
            // desync the W11-10 comment promised against. The predicate is the SAME
            // "*stopped," snapshot() already strips, so the normal path (queue empty, the
            // first rx event is the stop) is byte-identical.
            if let Some(raw) = next_queued_stop(&mut self.events) {
                return Ok(raw);
            }
            match self.rx.recv_sliced(deadline, &self.cancel) {
                RecvOutcome::Got(ReaderLine(LineKind::Event(raw))) if raw.starts_with("*stopped,") => return Ok(raw),
                RecvOutcome::Got(ReaderLine(LineKind::Event(_))) => {} // non-stop notification — keep waiting
                RecvOutcome::Got(ReaderLine(LineKind::Eof)) | RecvOutcome::Disconnected => {
                    return Err(self.engine_death())
                }
                RecvOutcome::Got(ReaderLine(LineKind::Other)) => {}
                RecvOutcome::Got(ReaderLine(_)) => {} // result records of already-answered transacts
                RecvOutcome::TimedOut => {
                    return Err(self.wait_err("the program did not stop in time — Stop the session and retry"))
                }
                RecvOutcome::Interrupted => return Err("the step was interrupted by Stop".into()),
            }
        }
    }

    fn read_output(&self) -> (String, bool) {
        // pass #123 (attack-surface P2): O(cap) read — a debug session is exactly where
        // a program prints in a loop, and this used to `std::fs::read` the ENTIRE file
        // on every step/continue/next before throwing away all but the first cap bytes.
        // Display semantics preserved exactly: the file's FIRST cap bytes (what the
        // old code showed after truncation), same UTF-8 boundary handling, same flag.
        let len = match std::fs::metadata(&self.out_path) {
            Ok(m) => m.len(),
            Err(_) => return (String::new(), false), // nothing flushed yet — honest empty
        };
        if len == 0 {
            return (String::new(), false);
        }
        let truncated = len > OUTPUT_SNAPSHOT_CAP as u64;
        let want = if truncated { OUTPUT_SNAPSHOT_CAP } else { len as usize };
        use std::io::Read;
        let mut bytes = Vec::with_capacity(want);
        match std::fs::File::open(&self.out_path) {
            Ok(f) => {
                if f.take(want as u64).read_to_end(&mut bytes).is_err() {
                    return (String::new(), false);
                }
            }
            Err(_) => return (String::new(), false),
        }
        let mut s = decode_output(&bytes, truncated);
        if truncated {
            s.push_str(OUTPUT_TRUNCATION_MARK);
        }
        (s, truncated)
    }

    fn snapshot(&mut self, stop_raw: &str) -> Result<DebugSnapshot, String> {
        let (output, output_truncated) = self.read_output();
        let stopped_v = stop_raw.strip_prefix("*stopped,").unwrap_or("");
        let (exited,exit_code)=mi_exit(stopped_v);
        if exited {
            return Ok(DebugSnapshot {
                line: None,
                function: None,
                locals: Vec::new(),
                locals_truncated: false,
                output,
                output_truncated,
                exited: true,
                exit_code,
                overflow: false,
            });
        }
        // frame: current line + function
        let (mut line, mut function) = (None, None);
        if let Ok(rest) = self.transact("-stack-info-frame", STEP_TIMEOUT) {
            if let Some(frame) = parse_mi(&rest).as_ref().and_then(|v| v.get("frame")) {
                line = frame.get("line").and_then(|l| l.as_str()).and_then(|s| s.parse().ok());
                function = frame.get("func").and_then(|f| f.as_str()).map(|s| s.to_string());
            }
        }
        // locals: --all-values with print elements capped at session start; still cap here
        let (mut locals, mut locals_truncated) = (Vec::new(), false);
        if let Ok(rest) = self.transact("-stack-list-variables --all-values", STEP_TIMEOUT) {
            if let Some(vars) = parse_mi(&rest).as_ref().and_then(|v| v.get("variables")).and_then(|v| v.as_list()) {
                // pass #142 (W8-09): the running cost is tracked incrementally — the old
                // loop re-summed every prior local on every row (O(n²) on wide frames).
                let mut running = 0usize;
                for var in vars {
                    let name = var.get("name").and_then(|n| n.as_str()).unwrap_or("").to_string();
                    if name.is_empty() {
                        continue;
                    }
                    let kind = var.get("type").and_then(|t| t.as_str()).unwrap_or("").to_string();
                    let value = var.get("value").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    let cost = name.len() + kind.len() + value.len() + 24;
                    if running + cost > LOCALS_JSON_CAP {
                        locals_truncated = true;
                        break;
                    }
                    running += cost;
                    locals.push(DebugLocal { name, kind, value });
                }
            }
        }
        Ok(DebugSnapshot { line, function, locals, locals_truncated, output, output_truncated, exited: false, exit_code: None, overflow: false })
    }
}

/// pass #163 (wave-12 W12-19): pop queued gdb events until the next *stopped, skipping the
/// async notifications (=thread-*, =library-loaded, *running, …) that transact() queues
/// before an exec's result token. Returns None when no stop is queued — the caller then
/// reads the engine stream. The "*stopped," predicate is the one snapshot() already relies
/// on, so this cannot reject a record snapshot() would have understood.
fn next_queued_stop(events: &mut VecDeque<String>) -> Option<String> {
    while let Some(raw) = events.pop_front() {
        if raw.starts_with("*stopped,") {
            return Some(raw);
        }
    }
    None
}

fn spawn_reader(
    child_stdout: std::process::ChildStdout,
    tx: mpsc::Sender<ReaderLine>,
    pending: std::sync::Arc<std::sync::atomic::AtomicUsize>,
    shutdown: std::sync::Arc<std::sync::atomic::AtomicBool>,
) {
    use std::sync::atomic::Ordering;
    std::thread::spawn(move || {
        let mut reader = BufReader::new(child_stdout);
        while let Ok(Some(line)) = read_line_capped(&mut reader, LINE_CAP) {
            // pass #142 (W8-09): backpressure — when the consumer falls behind, the
            // reader STOPS reading; the OS pipe fills and the producing side blocks.
            // delcc-side memory stays bounded no matter what the engine streams.
            while !shutdown.load(Ordering::SeqCst) && pending.load(Ordering::SeqCst) >= CHANNEL_HIGH_WATER {
                std::thread::sleep(Duration::from_millis(2));
            }
            let trimmed = line.trim_end().to_string();
            if trimmed == "(gdb)" {
                continue;
            }
            let kind = classify(&trimmed);
            pending.fetch_add(1, Ordering::SeqCst);
            if tx.send(ReaderLine(kind)).is_err() {
                break;
            }
        }
        pending.fetch_add(1, Ordering::SeqCst);
        let _ = tx.send(ReaderLine(LineKind::Eof));
    });
}

/// Compiles nothing here — the caller (cph.rs debug_start) has already built the artifact
/// through the allowlist. Spawns the engine for the language (gdb for the compiled
/// family, pdb for python), breaks on the language's entry, runs with file redirection,
/// and returns the first snapshot (stopped, or exited if entry never hit).
pub struct StartParams {
    pub lang_key: String,
    pub exe: PathBuf,
    pub source_path: PathBuf, // the draft inside the build dir (the pdb lane exec's THIS)
    pub dir: PathBuf,     // owns the build dir; removed on Drop
    pub stdin_text: String,
    pub compiler_binary: String,
    // pass #142 (wave-8 W8-06): whether the compiler is a trusted installation (detected
    // without consent). Only then may the sibling gdb be auto-trusted.
    pub compiler_trusted: bool,
    pub guard: crate::cph::JobGuard,
    #[cfg(windows)]
    pub job: Option<crate::cph::job::Job>,
}

pub(crate) fn start(params: StartParams, consent: &dyn Fn(&str, &std::sync::atomic::AtomicBool) -> crate::cph::DebuggerConsent) -> Result<DebugSnapshot, String> {
    // pass #124: engine dispatch — python rides pdb (its own lane below); the compiled
    // family rides gdb with per-language entry symbols. The consent gate (A3 symmetry,
    // pass #129; provenance-aware since #142) only concerns the gdb lane's debugger
    // candidates: PATH-class always, and the sibling of a non-trusted compiler.
    if params.lang_key == "python" {
        return start_pdb(params);
    }
    start_gdb(params, consent)
}

fn start_gdb(params: StartParams, consent: &dyn Fn(&str, &std::sync::atomic::AtomicBool) -> crate::cph::DebuggerConsent) -> Result<DebugSnapshot, String> {
    let cancel=params.guard.cancellation();
    if cancel.load(std::sync::atomic::Ordering::SeqCst) { let _=std::fs::remove_dir_all(&params.dir);return Err("debug start was cancelled".into()); }
    let (gdb_path, ver) = match find_gdb(&params.compiler_binary, params.compiler_trusted, &cancel, consent) {
        Ok(gv) => gv,
        // F3b (the Gemini audit): the find failure after stop_session leaked
        // params.dir (the compiled artifacts in %TEMP%) — clean it up like every
        // other failure path.
        Err(e) => { let _ = std::fs::remove_dir_all(&params.dir); return Err(e); }
    };
    if cancel.load(std::sync::atomic::Ordering::SeqCst) {
        let _ = std::fs::remove_dir_all(&params.dir);
        return Err("debug start was cancelled".into());
    }
    let dir = params.dir.clone();
    let in_path = dir.join("stdin.txt");
    let out_path = dir.join("stdout.txt");
    let cleanup = |e: String| { let _ = std::fs::remove_dir_all(&dir); e };
    std::fs::write(&in_path, &params.stdin_text).map_err(|e| cleanup(format!("write stdin: {e}")))?;
    // pass #145 (wave-9 W9-01): pre-create the output file exactly as the pdb lane does
    // — the watcher's first tick lands +500 ms after spawn, but this file only appeared
    // when gdb's `run … > stdout.txt` started the inferior (after the break-insert
    // round trips), so a slow boot raced and lost and the guard never armed.
    std::fs::File::create(&out_path).map_err(|e| cleanup(format!("open output: {e}")))?;

    let gdb_str = gdb_path.to_string_lossy().into_owned();
    let mut cmd = crate::cph::new_cmd(&gdb_str);
    cmd // pass #123 (attack-surface A3): `-nx` skips user/system .gdbinit — MI needs no
        // init-file conveniences, and an init file is one more thing the plant-a-file
        // adversary (the A2 class) could inject into every debug session.
        .args(["--quiet", "-nx", "--interpreter=mi2"])
        .arg(&params.exe)
        .current_dir(&dir)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    // pass #142 (wave-8 W8-10): the engine is created SUSPENDED, assigned to its
    // KILL_ON_JOB_CLOSE job, then resumed — the old spawn-then-track window let a fast
    // gdb spawn the inferior before containment landed (the inferior inherited no job).
    #[cfg(windows)]
    let (mut child, attached) = match crate::cph::spawn_tracked_suspended(&mut cmd, None) {
        Ok(pair) => pair,
        Err(e) => return Err(cleanup(format!("spawn gdb: {e}"))),
    };
    #[cfg(windows)]
    let job = params.job.or(attached);
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        // pass #144 (wave-8 W8-L18): the gdb tree runs as its own process group so
        // kill_tree's negative-pid signal reaches every descendant — the same
        // guarantee the normal capture path has had since pass #96.
        cmd.process_group(0);
    }
    #[cfg(not(windows))]
    let mut child = match crate::process::spawn(&mut cmd) {
        Ok(c) => c,
        Err(e) => return Err(cleanup(format!("spawn gdb: {e}"))),
    };
    child.cleanup_dir(dir.clone());
    let stdout = child.stdout.take().ok_or("gdb stdout")?;
    let stdin = child.stdin.take().ok_or("gdb stdin")?;
    let (tx, rx) = mpsc::channel();
    let pending = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0));
    let watcher_stop = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    spawn_reader(stdout, tx, pending.clone(), watcher_stop.clone());
    let overflow = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    // pass #142 (W8-08): the watcher needs the engine pid and the output path before
    // both move into the Session.
    let engine_pid=child.id();
    #[cfg(windows)]
    let terminate:Box<dyn Fn()->bool+Send>={ let owned=job.clone(); Box::new(move ||owned.as_ref().is_some_and(|j|j.terminate())) };
    #[cfg(not(windows))]
    let terminate:Box<dyn Fn()->bool+Send>=Box::new(move ||crate::cph::kill_tree_reported(engine_pid));
    spawn_output_watcher(out_path.clone(), engine_pid, overflow.clone(), watcher_stop.clone(),terminate);

    let mut s = Session {
        child,
        stdin: Some(stdin),
        rx: BoundedRecv { rx, pending },
        out_path,
        seq: 0,
        events: VecDeque::new(),
        overflow,
        watcher_stop,
        cancel:cancel.clone(),
        shutdown_done:false,
        #[cfg(windows)]
        _job: job,
        _guard: params.guard,
    };
    let _ = format!("gdb {ver}"); // version surfaced in errors by find_gdb; kept for logs

    // handshake: first prompt, then the settings, the breakpoint, and the run
    s.transact("-gdb-set pagination off", STEP_TIMEOUT)?;
    s.transact("-gdb-set print elements 64", STEP_TIMEOUT)?;
    // pass #124: the entry symbol is per language — plain `main` lands in std's
    // lang_start shim on Rust, and Go's entry is main.main; each tries its table in
    // order and an honest error names every symbol that missed.
    let symbols: &[&str] = match params.lang_key.as_str() {
        "rust" => &["main::main", "main"],
        "go" => &["main.main"],
        "pascal" => &["main", "PASCALMAIN"],
        _ => &["main"],
    };
    let mut last_err: Option<String> = None;
    let mut broke = false;
    for sym in symbols {
        match s.transact(&format!("-break-insert {sym}"), STEP_TIMEOUT) {
            Ok(_) => { broke = true; break; }
            Err(e) => last_err = Some(format!("no {sym}() to break on: {e}")),
        }
    }
    if !broke {
        let _ = stop_inner(&mut s);
        return Err(last_err.unwrap_or_else(|| "no entry symbol to break on".into()));
    }
    // pass #126 (He, live: `gdb: msg="Problem parsing arguments: …"`): the console
    // command's OWN quotes terminate the MI string — gdb parsed `run < ` and choked
    // (reproduced live on Strawberry gdb: unescaped = parse error, escaped = runs).
    // The inner quotes are MI-escaped so the console parser sees `run < "…" > "…"` whole.
    let run_cmd = mi_escape_console(&build_run_command(&in_path, &s.out_path));
    s.transact(&format!("-interpreter-exec console \"{run_cmd}\""), STEP_TIMEOUT)?;
    let stop_raw = s.wait_stopped(STEP_TIMEOUT)?;
    let snap = s.snapshot(&stop_raw)?;

    // A request-owned Stop remains authoritative throughout startup. Publication
    // checks that same token again under SESSION so a late start cannot resurrect
    // the cancelled owner or inherit cancellation from a different request.
    if cancel.load(std::sync::atomic::Ordering::SeqCst) {
        let _ = stop_inner(&mut s);
        return Err("the session was stopped during startup".into());
    }
    let mut slot = SESSION.lock().map_err(|_| "debug session lock poisoned")?;
    // Stop signals the owner token before waiting for this lock.
    if cancel.load(std::sync::atomic::Ordering::SeqCst) {
        let _ = stop_inner(&mut s);
        return Err("the session was stopped during startup".into());
    }
    *slot = Some(Engine::Gdb(s));
    Ok(snap)
}

/// MI string escaping for `-interpreter-exec console "…"` — the inner quotes of the
/// console command must not terminate the MI string (pass #126, reproduced live).
fn mi_escape_console(cmd: &str) -> String {
    cmd.replace('"', "\\\"")
}

fn stop_inner(s: &mut Session) -> Result<(), String> {
    if let Some(stdin) = s.stdin.as_mut() {
        let _ = writeln!(stdin, "0-gdb-exit");
        let _ = stdin.flush();
    }
    Ok(())
}

/// One debugging step. kind: over | into | out | continue.
/// pass #130 (He: "Slider to choose steps on [Step-by-step]"): one click may advance
/// SEVERAL engine steps — the slider's count rides `steps` (clamped 1..=20). The loop
/// repeats the same engine step and breaks early when the program exits, returning the
/// LAST snapshot; intermediate locations are deliberately not rendered (skipping is the
/// feature), the final location/locals/output are. Every engine error propagates;
/// a normal program exit returns its terminal snapshot. `continue` is FORCED to
/// a single engine step: N>1 continues would silently skip N breakpoints, which is
/// nobody's mental model of "steps per click".
fn collect_steps(mut count:u32, mut step:impl FnMut()->Result<DebugSnapshot,String>)->Result<DebugSnapshot,String> {
    let mut last=None;
    while count>0 { let snapshot=step()?; let exited=snapshot.exited; last=Some(snapshot); if exited {break;} count-=1; }
    last.ok_or_else(||"debug step produced no stop".into())
}
fn with_step_session<T,R>(slot:&Mutex<Option<T>>, request:Option<&str>, accepts:impl FnOnce(&T,Option<&str>)->bool, action:impl FnOnce(&mut T)->Result<R,String>)->Result<R,String> {
    let mut slot=slot.lock().map_err(|_|"debug session lock poisoned")?;
    let session=slot.as_mut().ok_or("no debug session is running")?;
    if !accepts(session,request) { return Err("debug step owner is missing, stale or cancelled".into()); }
    action(session)
}
pub fn step(kind: &str, steps: u32, request:Option<&str>) -> Result<DebugSnapshot, String> {
    if !matches!(kind,"over"|"into"|"out"|"continue") {return Err(format!("unknown step kind '{kind}'"));}
    let steps=if kind=="continue" {1} else {steps.clamp(1,20)};
    with_step_session(&SESSION,request,|engine,request| match engine {
        Engine::Gdb(s)=>s._guard.matches_step_request(request),
        Engine::Pdb(s)=>s._guard.matches_step_request(request),
    },|engine| match engine {
        Engine::Gdb(s)=>{
            let exec=match kind {"over"=>"-exec-next","into"=>"-exec-step","out"=>"-exec-finish",_=>"-exec-continue"};
            collect_steps(steps,|| {let stop=s.transact(exec,STEP_TIMEOUT).and_then(|_|s.wait_stopped(STEP_TIMEOUT))?;s.snapshot(&stop)})
        },
        Engine::Pdb(s)=>collect_steps(steps,||s.step(kind)),
    })
}

// ---------- pass #124: the python lane (pdb) ----------
// A generated wrapper runs the draft under pdb with separate control, output,
// and diagnostic streams: stdin is the case file, process stdout is the PDB
// control pipe, sys.stdout is the session output file, and stderr is a bounded
// diagnostic tail. Debuggee stderr cannot forge a PDB stop/locals frame. Locals
// carry random per-session markers to reduce accidental/stale collisions; the
// executed code can inspect process handles and wrapper state, so none of this
// isolates hostile same-process Python.

pub struct PdbSession {
    child: Child,
    stdin: Option<ChildStdin>,
    rx: BoundedRecv<String>, // PDB control stdout; debuggee stderr is drained separately
    out_path: PathBuf,
    stderr_tail: std::sync::Arc<Mutex<VecDeque<String>>>, // drained continuously, display-capped
    protocol_tail: VecDeque<String>,
    locals_nonce: String,
    overflow: std::sync::Arc<std::sync::atomic::AtomicBool>,
    watcher_stop: std::sync::Arc<std::sync::atomic::AtomicBool>,
    cancel: std::sync::Arc<std::sync::atomic::AtomicBool>,
    shutdown_done: bool,
    #[cfg(windows)]
    _job: Option<crate::cph::job::Job>,
    _guard: crate::cph::JobGuard,
}

impl PdbSession {
    fn shutdown(&mut self)->Result<(),String> {
        if self.shutdown_done { return Ok(()); }
        self.shutdown_done=true;
        self.cancel.store(true,std::sync::atomic::Ordering::SeqCst);
        self.watcher_stop.store(true,std::sync::atomic::Ordering::SeqCst);
        #[cfg(windows)] if let Some(job)=self._job.take() { let _=job.terminate(); drop(job); }
        #[cfg(not(windows))] crate::cph::kill_tree(self.child.id());
        self.child.terminate_and_wait().map(|_|()).map_err(|e|format!("debug termination: {e}"))
    }
}
impl Drop for PdbSession { fn drop(&mut self) { if let Err(e)=self.shutdown() { eprintln!("delcc: {e}"); } } }

/// The wrapper: JSON string literals are valid Python string literals for every escape
/// we emit, so paths ride without quoting hazards. `Pdb(stdin=sys.__stdin__)` is the
/// command pipe; the case file remains sys.stdin, while sys.stdout writes through to
/// the output file without buffering.
/// pass #126 (He, live: "the wrapper exited before the first stop" on a valid draft):
/// the old script called the PRIVATE `Pdb._runscript`, which does not exist in the
/// 3.12.6/3.14.3 Windows builds at all (reproduced live — AttributeError on both).
/// The rewrite uses the public bdb surface only: reset + set_step stops at the first
/// EXECUTABLE line (comments/shebangs included in the file don't matter), and
/// `Pdb.run(code, main-globals)` executes the draft with __name__ == "__main__".
/// Verified live on 3.12.6 and 3.14.3: initial stop line 1 → n → line 2 → c → output.
fn pdb_wrapper_script(source: &Path, stdin_file: &Path, stdout_file: &Path, nonce: &str) -> String {
    let src = serde_json::to_string(&source.to_string_lossy().replace('\\', "/")).unwrap_or_else(|_| "\"\"".into());
    let inp = serde_json::to_string(&stdin_file.to_string_lossy().replace('\\', "/")).unwrap_or_else(|_| "\"\"".into());
    let out = serde_json::to_string(&stdout_file.to_string_lossy().replace('\\', "/")).unwrap_or_else(|_| "\"\"".into());
    let stop = serde_json::to_string(&pdb_stop_marker(nonce)).unwrap_or_else(|_| "\"\"".into());
    format!(
        "import sys, pdb, io\n_t = {src}\nsys.argv = [_t]\nsys.stdin = open({inp}, \"r\", encoding=\"utf-8\", errors=\"replace\")\n_out_raw = open({out}, \"wb\", buffering=0)\nsys.stdout = io.TextIOWrapper(_out_raw, encoding=\"utf-8\", errors=\"replace\", write_through=True)\nclass _DelccPdb(pdb.Pdb):\n def print_stack_entry(self, frame_lineno, prompt_prefix='\\n-> '):\n  frame, lineno = frame_lineno\n  if frame is not self.curframe: return\n  function = frame.f_code.co_name or '<lambda>'\n  record = '\\n' + {stop} + '> (' + str(lineno) + ')' + function + '()\\n'\n  sys.__stdout__.write(record)\n  sys.__stdout__.flush()\n_d = _DelccPdb(stdin=sys.__stdin__, stdout=sys.__stdout__)\n_d.reset()\n_d.set_step()\n_g = {{\"__name__\": \"__main__\", \"__file__\": _t, \"__builtins__\": __builtins__}}\n_d.run(compile(open(_t, \"rb\").read(), _t, \"exec\"), _g)\n"
    )
}

/// Parses pdb's ordinary location text. The session-marked control frame uses a
/// pathless `> (<line>)<func>()` body; frame boundaries and nonce are checked by
/// `parse_pdb_stop_frame` before this parser sees it.
pub fn parse_pdb_location(line: &str) -> Option<(u32, Option<String>)> {
    let rest = line.trim_start_matches("(Pdb) ").trim().strip_prefix("> ")?;
    let body = rest.strip_suffix("()")?;
    let open = body.rfind('(')?;
    let close = body[open..].find(')')? + open;
    let digits = &body[open + 1..close];
    if digits.is_empty() || !digits.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let n = digits.parse::<u32>().ok()?;
    let func = body[close + 1..].trim().to_string();
    Some((n, if func.is_empty() { None } else { Some(func) }))
}

fn spawn_line_reader(
    child_stdout: std::process::ChildStdout,
    tx: mpsc::Sender<String>,
    pending: std::sync::Arc<std::sync::atomic::AtomicUsize>,
    shutdown: std::sync::Arc<std::sync::atomic::AtomicBool>,
) {
    use std::sync::atomic::Ordering;
    std::thread::spawn(move || {
        let mut reader = BufReader::new(child_stdout);
        // pass #142 (W8-09): byte-capped lines + consumer backpressure — a python
        // draft flooding ITS stderr can no longer balloon the reader or the channel.
        while let Ok(Some(line)) = read_line_capped(&mut reader, LINE_CAP) {
            while !shutdown.load(Ordering::SeqCst) && pending.load(Ordering::SeqCst) >= CHANNEL_HIGH_WATER {
                std::thread::sleep(Duration::from_millis(2));
            }
            pending.fetch_add(1, Ordering::SeqCst);
            if tx.send(line).is_err() {
                break;
            }
        }
        // EOF — the channel disconnects; wait_location maps that to "the program is gone"
    });
}

const PDB_TAIL_LINES: usize = 60;
const PDB_TAIL_BYTES: usize = 32 * 1024;
const PDB_LINE_TRUNCATED: &str = " [line truncated]";
const OUTPUT_TRUNCATION_MARK: &str = "\n…(output so far, truncated)";
fn pdb_locals_reply_marker(nonce: &str) -> String { format!("__DELCC_LOCALS_JSON_v1_{nonce}__:") }
fn pdb_locals_error_marker(nonce: &str) -> String { format!("__DELCC_LOCALS_ERROR_v1_{nonce}__:") }
fn pdb_stop_marker(nonce: &str) -> String { format!("__DELCC_STOP_v1_{nonce}__") }
fn parse_pdb_stop_frame(line: &str, nonce: &str) -> Option<(u32, Option<String>)> {
    let line = line.trim_start_matches("(Pdb) ").trim();
    let line = line.strip_prefix(&pdb_stop_marker(nonce))?;
    parse_pdb_location(line.trim_start())
}

// Random per-session frame suffixes reduce accidental/stale frame collisions.
// Python source is in-process and can inspect wrapper objects/handles, so this
// is neither secrecy nor a security boundary.
#[cfg(unix)]
fn pdb_nonce() -> Result<String, String> {
    use std::io::Read;
    let mut bytes = [0u8; 16];
    std::fs::File::open("/dev/urandom").and_then(|mut f| f.read_exact(&mut bytes))
        .map_err(|e| format!("PDB control entropy unavailable: {e}"))?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

#[cfg(windows)]
fn pdb_nonce() -> Result<String, String> {
    #[link(name = "bcrypt")]
    extern "system" {
        fn BCryptGenRandom(algorithm: *mut std::ffi::c_void, buffer: *mut u8, length: u32, flags: u32) -> i32;
    }
    let mut bytes = [0u8; 16];
    // BCRYPT_USE_SYSTEM_PREFERRED_RNG; no algorithm handle or config is needed.
    let status = unsafe { BCryptGenRandom(std::ptr::null_mut(), bytes.as_mut_ptr(), bytes.len() as u32, 2) };
    if status != 0 { return Err(format!("PDB control entropy unavailable (NTSTATUS {status:#x})")); }
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

#[cfg(not(any(unix, windows)))]
fn pdb_nonce() -> Result<String, String> { Err("PDB control entropy unavailable on this platform".into()) }

fn push_pdb_tail(tail: &mut VecDeque<String>, mut line: String) {
    if line.len() > PDB_TAIL_BYTES {
        truncate_tail_bytes(&mut line, PDB_TAIL_BYTES - PDB_LINE_TRUNCATED.len());
        line.push_str(PDB_LINE_TRUNCATED);
    }
    // Each older line contributes one separator when the snapshot joins the tail.
    while !tail.is_empty()
        && (tail.len() >= PDB_TAIL_LINES
            || tail.iter().map(|l| l.len() + 1).sum::<usize>() + line.len() > PDB_TAIL_BYTES)
    {
        tail.pop_front();
    }
    tail.push_back(line);
}

fn pdb_locals_command(nonce: &str) -> String {
    // PDB's p command quotes JSON using Python repr. A fixed exec command emits
    // a session-marked reply on PDB's control stdout; ordinary debuggee stderr is
    // drained separately. The marker reduces collisions, not same-process forgery.
    // Lead with a newline to terminate pre-existing partial control noise, then
    // write the marker, payload and final newline together. Separate writes let
    // raw fd-1 output split a frame. One write narrows that race; it does not make
    // large frames atomic or isolate hostile code in the same Python process.
    const EXPR: &str = "__import__('json').dumps([[str(k), type(v).__name__, repr(v)[:2000]] for k, v in sorted(locals().items(), key=lambda i: str(i[0]))[:200]])";
    let reply = pdb_locals_reply_marker(nonce);
    let error = pdb_locals_error_marker(nonce);
    let script = format!(
        "try:\n __import__('sys').__stdout__.write('\\n' + {reply:?} + {EXPR} + '\\n')\n __import__('sys').__stdout__.flush()\nexcept __import__('builtins').BaseException:\n __import__('sys').__stdout__.write('\\n' + {error:?} + 'evaluation failed\\n')\n __import__('sys').__stdout__.flush()"
    );
    format!("!exec({})", serde_json::to_string(&script).expect("fixed PDB command string"))
}

fn parse_pdb_locals_reply(line: &str, nonce: &str) -> Result<Option<(Vec<DebugLocal>, bool)>, String> {
    if line.starts_with(&pdb_locals_error_marker(nonce)) {
        return Err("pdb locals evaluation failed".into());
    }
    let reply_marker = pdb_locals_reply_marker(nonce);
    let Some(payload) = line.strip_prefix(&reply_marker) else { return Ok(None); };
    // read_line_capped retains at most LINE_CAP bytes. A marked frame reaching
    // that fence is incomplete/oversized, not a successful partial locals reply.
    if line.len() >= LINE_CAP { return Err("pdb locals protocol: oversized reply".into()); }
    let rows: Vec<[String; 3]> = serde_json::from_str(payload)
        .map_err(|_| "pdb locals protocol: malformed JSON reply".to_string())?;
    let mut truncated = rows.len() > 200;
    let mut locals = Vec::new();
    let mut running = 0usize;
    for [name, kind, value] in rows.into_iter().take(200) {
        let cost = name.len() + kind.len() + value.len() + 24;
        if running + cost > LOCALS_JSON_CAP { truncated = true; break; }
        running += cost;
        locals.push(DebugLocal { name, kind, value });
    }
    Ok(Some((locals, truncated)))
}

fn receive_pdb_locals(
    receiver: &BoundedRecv<String>,
    cancel: &std::sync::atomic::AtomicBool,
    nonce: &str,
    tail: &mut VecDeque<String>,
    deadline: Instant,
) -> Result<(Vec<DebugLocal>, bool), String> {
    loop {
        match receiver.recv_sliced(deadline, cancel) {
            RecvOutcome::Got(raw) => {
                let line = raw.trim_start_matches("(Pdb) ").trim_end();
                if line.is_empty() { continue; }
                if let Some(reply) = parse_pdb_locals_reply(line, nonce)? { return Ok(reply); }
                push_pdb_tail(tail, line.to_string());
            }
            RecvOutcome::TimedOut => return Err("pdb locals reply timed out".into()),
            RecvOutcome::Disconnected => return Err("pdb locals protocol disconnected".into()),
            RecvOutcome::Interrupted => return Err("pdb locals query cancelled by Stop".into()),
        }
    }
}

fn spawn_pdb_stderr_tail_reader(
    child_stderr: std::process::ChildStderr,
    tail: std::sync::Arc<Mutex<VecDeque<String>>>,
    shutdown: std::sync::Arc<std::sync::atomic::AtomicBool>,
) {
    use std::sync::atomic::Ordering;
    std::thread::spawn(move || {
        let mut reader = BufReader::new(child_stderr);
        while !shutdown.load(Ordering::SeqCst) {
            // One extra byte distinguishes an exact fit from a clipped line.
            // read_line_capped still consumes the entire physical line.
            match read_line_capped(&mut reader, PDB_TAIL_BYTES + 1) {
                Ok(Some(line)) => {
                    let mut guard = tail.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
                    push_pdb_tail(&mut guard, line);
                }
                Ok(None) | Err(_) => break,
            }
        }
    });
}

fn drain_pdb_stderr_tail(tail: &Mutex<VecDeque<String>>) -> Vec<String> {
    let mut guard = tail.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    guard.drain(..).collect()
}

fn append_pdb_output(output: &mut String, mut truncated: bool, lines: Vec<String>) -> bool {
    let tail = lines.join("\n");
    if !tail.is_empty() {
        if !output.is_empty() {
            output.push('\n');
        }
        output.push_str(&tail);
    }
    if output.len() > OUTPUT_SNAPSHOT_CAP {
        truncate_tail_bytes(output, OUTPUT_SNAPSHOT_CAP.saturating_sub(OUTPUT_TRUNCATION_MARK.len()));
        output.push_str(OUTPUT_TRUNCATION_MARK);
        truncated = true;
    }
    truncated
}

// pass #163 (wave-12 W12-06): truncate a String to at most `cap` BYTES, on a CHAR
// BOUNDARY. A plain `truncate(cap)` panics when cap lands mid-codepoint, and pdb stderr
// carries multibyte UTF-8 (Unicode identifiers and exception messages) — that panic
// poisons the session mutex, failing every later debug op. Walk back to the nearest
// boundary at or below cap (at most 3 bytes for UTF-8). Pure so the rule is testable
// without constructing a PdbSession.
fn truncate_tail_bytes(line: &mut String, cap: usize) {
    if line.len() <= cap {
        return;
    }
    let mut end = cap;
    while end > 0 && !line.is_char_boundary(end) {
        end -= 1;
    }
    line.truncate(end);
}

impl PdbSession {
    /// pass #142 (W8-08): the pdb wrapper's death is either the stream ending or the
    /// output watcher killing the tree — the overflow verdict wins when raised.
    fn engine_death(&self) -> String {
        use std::sync::atomic::Ordering;
        if self.overflow.load(Ordering::SeqCst) {
            "the program's output overflowed the 32 MiB session cap — the session was stopped".into()
        } else {
            "the wrapper exited".into()
        }
    }

    fn wait_err(&self, default: &'static str) -> String {
        use std::sync::atomic::Ordering;
        if self.overflow.load(Ordering::SeqCst) {
            self.engine_death()
        } else {
            default.into()
        }
    }

    fn send(&mut self, cmd: &str) -> Result<(), String> {
        let stdin = self.stdin.as_mut().ok_or("pdb stdin closed")?;
        writeln!(stdin, "{cmd}").map_err(|e| format!("pdb write: {e}"))?;
        stdin.flush().map_err(|e| format!("pdb flush: {e}"))
    }

    fn push_protocol_tail(&mut self, line: String) {
        push_pdb_tail(&mut self.protocol_tail, line);
    }

    /// Reads control stdout until the next session-marked location. Ok(None) means
    /// protocol EOF; explicit Stop still verifies child termination and cleanup.
    fn wait_location(&mut self, timeout: Duration) -> Result<Option<(u32, Option<String>)>, String> {
        let deadline = Instant::now() + timeout;
        loop {
            match self.rx.recv_sliced(deadline, &self.cancel) {
                RecvOutcome::Got(raw) => {
                    // Strip the prompt before trailing whitespace: a separator
                    // leaves prompt-only lines, and trimming first turns "(Pdb) "
                    // into "(Pdb)", leaking it into the program output tail.
                    let line = raw.trim_start_matches("(Pdb) ").trim_end().to_string();
                    if let Some(location) = parse_pdb_stop_frame(&line, &self.locals_nonce) {
                        return Ok(Some(location));
                    }
                    if !line.is_empty() {
                        self.push_protocol_tail(line);
                    }
                }
                RecvOutcome::TimedOut => {
                    return Err(self.wait_err("the program did not stop in time — Stop the session and retry"))
                }
                RecvOutcome::Disconnected => return Ok(None),
                RecvOutcome::Interrupted => return Err("the step was interrupted by Stop".into()),
            }
        }
    }

    /// json.dumps keeps the marked answer single-line and repr() pre-stringifies
    /// every value. A leading separator terminates partial control-pipe noise.
    /// Source row and repr-value limits do not bound encoded wire width: names and
    /// JSON escaping can still exceed it. The capped reader drains the whole line,
    /// and the parser refuses a malformed or oversized reply in its entirety.
    fn query_locals(&mut self) -> Result<(Vec<DebugLocal>, bool), String> {
        if self.cancel.load(std::sync::atomic::Ordering::SeqCst) {
            return Err("pdb locals query cancelled by Stop".into());
        }
        // Source row/value bounds still precede repr evaluation; a pathological
        // __repr__ can run arbitrary Python, so the owned deadline/Stop remains live.
        self.send(&pdb_locals_command(&self.locals_nonce)).map_err(|e| format!("pdb locals send failed: {e}"))?;
        receive_pdb_locals(&self.rx, &self.cancel, &self.locals_nonce, &mut self.protocol_tail, Instant::now() + STEP_TIMEOUT)
    }

    fn read_output(&self) -> (String, bool) {
        // same O(cap) shape as the gdb lane — the program's stdout file, first cap bytes
        let len = match std::fs::metadata(&self.out_path) {
            Ok(m) => m.len(),
            Err(_) => return (String::new(), false),
        };
        if len == 0 {
            return (String::new(), false);
        }
        let truncated = len > OUTPUT_SNAPSHOT_CAP as u64;
        let want = if truncated { OUTPUT_SNAPSHOT_CAP } else { len as usize };
        use std::io::Read;
        let mut bytes = Vec::with_capacity(want);
        match std::fs::File::open(&self.out_path) {
            Ok(f) => {
                if f.take(want as u64).read_to_end(&mut bytes).is_err() {
                    return (String::new(), false);
                }
            }
            Err(_) => return (String::new(), false),
        }
        (String::from_utf8_lossy(&bytes[..bytes.len().min(OUTPUT_SNAPSHOT_CAP)]).into_owned(), truncated)
    }

    fn snapshot(&mut self, line: Option<u32>, function: Option<String>) -> Result<DebugSnapshot, String> {
        let (locals, locals_truncated) = self.query_locals()?;
        let (mut output, output_truncated) = self.read_output();
        let diagnostics = drain_pdb_stderr_tail(&self.stderr_tail);
        let lines = self.protocol_tail.drain(..).chain(diagnostics).collect::<Vec<_>>();
        let output_truncated = append_pdb_output(&mut output, output_truncated, lines);
        Ok(DebugSnapshot { line, function, locals, locals_truncated, output, output_truncated, exited: false, exit_code: None, overflow: false })
    }

    fn exited_snapshot(&mut self) -> DebugSnapshot {
        // pass #164 (W11-L06): the overflow verdict rides the snapshot — an exit caused
        // by the output watcher's cap is flagged, never an anonymous exit_code: None
        // that the UI would paint as code 0.
        let (mut output, output_truncated) = self.read_output();
        let diagnostics = drain_pdb_stderr_tail(&self.stderr_tail);
        let lines = self.protocol_tail.drain(..).chain(diagnostics).collect::<Vec<_>>();
        let output_truncated = append_pdb_output(&mut output, output_truncated, lines);
        let overflow = self.overflow.load(std::sync::atomic::Ordering::SeqCst);
        DebugSnapshot { line: None, function: None, locals: Vec::new(), locals_truncated: false, output, output_truncated, exited: true, exit_code: None, overflow }
    }

    fn step(&mut self, kind: &str) -> Result<DebugSnapshot, String> {
        let cmd = match kind {
            "over" => "n",
            "into" => "s",
            "out" => "r", // pdb's return = finish the current frame
            _ => "c",
        };
        self.send(cmd)?;
        match self.wait_location(STEP_TIMEOUT)? {
            Some((line, function)) => self.snapshot(Some(line), function),
            None => Ok(self.exited_snapshot()), // protocol EOF; Stop owns verified child retirement
        }
    }
}

fn start_pdb(params: StartParams) -> Result<DebugSnapshot, String> {
    let cancel=params.guard.cancellation();
    if cancel.load(std::sync::atomic::Ordering::SeqCst) { let _=std::fs::remove_dir_all(&params.dir);return Err("debug start was cancelled".into()); }
    let dir = params.dir.clone();
    let in_path = dir.join("stdin.txt");
    let out_path = dir.join("stdout.txt");
    let cleanup = |e: String| { let _ = std::fs::remove_dir_all(&dir); e };
    let locals_nonce = pdb_nonce().map_err(cleanup)?;
    std::fs::write(&in_path, &params.stdin_text).map_err(|e| cleanup(format!("write stdin: {e}")))?;
    let wrapper = dir.join("pdb-wrapper.py");
    std::fs::write(&wrapper, pdb_wrapper_script(&params.source_path, &in_path, &out_path, &locals_nonce))
        .map_err(|e| cleanup(format!("write pdb wrapper: {e}")))?;
    std::fs::File::create(&out_path).map_err(|e| cleanup(format!("open output: {e}")))?;
    let mut cmd = crate::cph::new_cmd(&params.compiler_binary);
    cmd.arg("-u") // unbuffered — the protocol must never sit in a stdout buffer
        .arg(wrapper.as_os_str())
        .current_dir(&dir)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    // pass #142 (wave-8 W8-10): the same suspended → assign → resume order as the gdb lane.
    #[cfg(windows)]
    let (mut child, attached) = match crate::cph::spawn_tracked_suspended(&mut cmd, None) {
        Ok(pair) => pair,
        Err(e) => return Err(cleanup(format!("spawn python: {e}"))),
    };
    #[cfg(windows)]
    let job = params.job.or(attached);
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        cmd.process_group(0); // pass #144 (W8-L18): same group discipline as the gdb lane
    }
    #[cfg(not(windows))]
    let mut child = match crate::process::spawn(&mut cmd) {
        Ok(c) => c,
        Err(e) => return Err(cleanup(format!("spawn python: {e}"))),
    };
    child.cleanup_dir(dir.clone());
    let stderr = child.stderr.take().ok_or("python stderr")?;
    let stdout = child.stdout.take().ok_or("python control stdout")?;
    let stdin = child.stdin.take().ok_or("python stdin")?;
    let (tx, rx) = mpsc::channel();
    let pending = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0));
    let watcher_stop = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    spawn_line_reader(stdout, tx, pending.clone(), watcher_stop.clone());
    let stderr_tail = std::sync::Arc::new(Mutex::new(VecDeque::new()));
    spawn_pdb_stderr_tail_reader(stderr, stderr_tail.clone(), watcher_stop.clone());
    let overflow = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    let engine_pid=child.id();
    #[cfg(windows)]
    let terminate:Box<dyn Fn()->bool+Send>={ let owned=job.clone(); Box::new(move ||owned.as_ref().is_some_and(|j|j.terminate())) };
    #[cfg(not(windows))]
    let terminate:Box<dyn Fn()->bool+Send>=Box::new(move ||crate::cph::kill_tree_reported(engine_pid));
    spawn_output_watcher(out_path.clone(), engine_pid, overflow.clone(), watcher_stop.clone(),terminate);
    let mut s = PdbSession {
        child,
        stdin: Some(stdin),
        rx: BoundedRecv { rx, pending },
        out_path,
        stderr_tail,
        protocol_tail: std::collections::VecDeque::new(),
        locals_nonce,
        overflow,
        watcher_stop,
        cancel:cancel.clone(),
        shutdown_done:false,
        #[cfg(windows)]
        _job: job,
        _guard: params.guard,
    };
    // the initial stop: set_step parks on the draft's first executable line
    match s.wait_location(STEP_TIMEOUT)? {
        Some((line, function)) => {
            let snap = s.snapshot(Some(line), function)?;
            // pass #164 (W11-L08): the same publication-point re-check as the gdb lane.
            // The pdb lane has no stop_inner (that is the gdb engine's helper): the
            // polite quit + the tree kill inline, exactly what stop_session does.
            if cancel.load(std::sync::atomic::Ordering::SeqCst) {
                if let Some(stdin) = s.stdin.as_mut() {
                    let _ = writeln!(stdin, "q");
                    let _ = stdin.flush();
                }
                s.shutdown()?;
                return Err("the session was stopped during startup".into());
            }
            let mut slot = SESSION.lock().map_err(|_| "debug session lock poisoned")?;
            // SW-N1 (the wave-16 adjudication): the same re-check as the gdb lane.
            if cancel.load(std::sync::atomic::Ordering::SeqCst) {
                if let Some(stdin) = s.stdin.as_mut() {
                    let _ = writeln!(stdin, "q");
                    let _ = stdin.flush();
                }
                s.shutdown()?;
                return Err("the session was stopped during startup".into());
            }
            *slot = Some(Engine::Pdb(s));
            Ok(snap)
        }
        // pass #126: diagnose-on-fail — the wrapper's stderr (the real traceback) rides
        // in the tail; the error carries it instead of a blind "may fail on import"
        None => {
            let tail: String = drain_pdb_stderr_tail(&s.stderr_tail).into_iter().chain(s.protocol_tail.drain(..)).collect::<Vec<_>>().join("\n");
            Err(if tail.is_empty() {
                "the wrapper exited before the first stop — the draft may fail on import".into()
            } else {
                format!("the wrapper exited before the first stop:\n{tail}")
            })
        }
    }
}

// ---------- tests (no gdb required) ----------

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn queued_step_rejects_replacement_before_any_engine_action() {
        // The worker is held before production admission while A is replaced by B.
        let slot=std::sync::Arc::new(Mutex::new(Some(("A",0))));
        let barrier=std::sync::Arc::new(std::sync::Barrier::new(2));
        let worker_slot=slot.clone(); let worker_barrier=barrier.clone();
        let worker=std::thread::spawn(move || {
            worker_barrier.wait();
            with_step_session(&worker_slot,Some("A"),|s,id|Some(s.0)==id,|s|{s.1+=1;Ok(())})
        });
        *slot.lock().unwrap()=Some(("B",0));
        barrier.wait();
        assert!(worker.join().unwrap().unwrap_err().contains("stale"));
        assert_eq!(*slot.lock().unwrap(),Some(("B",0)));
        with_step_session(&slot,Some("B"),|s,id|Some(s.0)==id,|s|{s.1+=1;Ok(())}).unwrap();
        assert_eq!(*slot.lock().unwrap(),Some(("B",1)));
        assert!(with_step_session(&slot,None,|s,id|Some(s.0)==id,|_|Ok(())).is_err());
    }

    fn pdb_test_receiver(lines: &[String]) -> BoundedRecv<String> {
        let (tx, rx) = mpsc::channel();
        for line in lines { tx.send(line.clone()).unwrap(); }
        BoundedRecv { rx, pending: std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(lines.len())) }
    }

    #[test]
    fn pdb_locals_frames_preserve_quotes_unicode_and_ordinary_logs() {
        let nonce = "nonce-for-test-only";
        let payload = serde_json::to_string(&vec![
            ["quoted", "str", "both ' and \" quotes"],
            ["text", "str", "héllo😀"],
        ]).unwrap();
        let receiver = pdb_test_receiver(&[
            "ordinary program stderr".into(),
            "[[\"JSON-looking\",\"program\",\"log\"]]".into(),
            format!("(Pdb) {}{payload}", pdb_locals_reply_marker(nonce)),
        ]);
        let cancel = std::sync::atomic::AtomicBool::new(false);
        let mut tail = VecDeque::new();
        let (locals, truncated) = receive_pdb_locals(&receiver, &cancel, nonce, &mut tail, Instant::now() + Duration::from_secs(1)).unwrap();
        assert!(!truncated); assert_eq!(locals.len(), 2);
        assert_eq!(locals[0].value, "both ' and \" quotes"); assert_eq!(locals[1].value, "héllo😀");
        assert_eq!(tail.len(), 2); assert_eq!(tail[0], "ordinary program stderr");
        assert!(tail[1].contains("JSON-looking"));
        let command = pdb_locals_command(nonce);
        assert!(command.starts_with("!exec(")); assert!(command.contains(&pdb_locals_reply_marker(nonce)));
        assert!(command.contains(&pdb_locals_error_marker(nonce))); assert!(command.contains("repr(v)[:2000]"));
        assert!(command.contains("[:200]"));
    }

    #[test]
    fn pdb_locals_malformed_oversized_and_evaluation_errors_fail_promptly() {
        let nonce = "nonce-for-test-only";
        let cancel = std::sync::atomic::AtomicBool::new(false);
        for (line, expected) in [
            (format!("{}[broken", pdb_locals_reply_marker(nonce)), "malformed JSON"),
            (format!("{}[[\"only\",\"two\"]]", pdb_locals_reply_marker(nonce)), "malformed JSON"),
            (format!("{}{}", pdb_locals_reply_marker(nonce), "x".repeat(LINE_CAP)), "oversized reply"),
            (format!("{}evaluation failed", pdb_locals_error_marker(nonce)), "evaluation failed"),
        ] {
            let receiver = pdb_test_receiver(&[line]);
            let mut tail = VecDeque::new(); let started = Instant::now();
            let error = receive_pdb_locals(&receiver, &cancel, nonce, &mut tail, Instant::now() + STEP_TIMEOUT).err().expect("marked bad reply is an error");
            assert!(error.contains(expected), "{error}"); assert!(started.elapsed() < Duration::from_secs(1));
            assert!(tail.is_empty(), "malformed protocol is not displayed as a program log");
        }
        let many = vec![["n", "int", "7"]; 201];
        let (locals, truncated) = parse_pdb_locals_reply(&format!("{}{}", pdb_locals_reply_marker(nonce), serde_json::to_string(&many).unwrap()), nonce).unwrap().unwrap();
        assert!(truncated); assert_eq!(locals.len(), 200);
        let value = "v".repeat(2000); let wide = vec![["n", "str", value.as_str()]; 64];
        let (locals, truncated) = parse_pdb_locals_reply(&format!("{}{}", pdb_locals_reply_marker(nonce), serde_json::to_string(&wide).unwrap()), nonce).unwrap().unwrap();
        assert!(truncated); assert!(locals.iter().map(|v|v.name.len()+v.kind.len()+v.value.len()+24).sum::<usize>() <= LOCALS_JSON_CAP);
    }

    #[test]
    fn pdb_locals_producer_wire_overflow_is_a_bounded_whole_reply_refusal() {
        let nonce = "nonce-for-test-only";
        let marker = pdb_locals_reply_marker(nonce);
        let value = "x".repeat(2000);
        let mut rows: Vec<[String; 3]> = Vec::new();
        let mut accepted_frame = String::new();
        for index in 0..200 {
            rows.push([format!("v{index}"), "str".into(), value.clone()]);
            let payload = serde_json::to_string(&rows).unwrap();
            let candidate = format!("{marker}{payload}");
            if candidate.len() >= LINE_CAP {
                rows.pop();
                break;
            }
            accepted_frame = candidate;
        }
        assert!(rows.len() < 200, "the serialized producer fixture must cross the wire fence");
        assert!(accepted_frame.len() < LINE_CAP);
        assert!(parse_pdb_locals_reply(&accepted_frame, nonce).is_ok(), "a complete under-cap frame remains parseable");

        rows.push(["overflow".into(), "str".into(), value]);
        let oversized = format!("{marker}{}", serde_json::to_string(&rows).unwrap());
        assert!(oversized.len() >= LINE_CAP);
        assert_eq!(
            parse_pdb_locals_reply(&oversized, nonce).err().as_deref(),
            Some("pdb locals protocol: oversized reply"),
            "producer overflow must refuse the complete query rather than publish partial locals"
        );
    }

    #[test]
    #[ignore = "opt-in Python producer/wire smoke: set DELCC_TEST_PYTHON to an absolute Python; run with an outer timeout"]
    fn production_pdb_locals_wire_boundaries_smoke() {
        let binary = std::env::var("DELCC_TEST_PYTHON").expect("set DELCC_TEST_PYTHON");
        assert!(std::path::Path::new(&binary).is_absolute());
        let nonce = "nonce-for-wire-smoke";
        let command = pdb_locals_command(nonce);
        let script: String = serde_json::from_str(command.strip_prefix("!exec(").unwrap().strip_suffix(')').unwrap()).unwrap();
        // Execute the actual generated producer, then send its bytes through the
        // same bounded reader and parser as a live PDB session. The following
        // sentinel verifies that an oversized physical line is fully drained.
        let driver = r#"
import builtins, sys
script, cap = sys.argv[1], int(sys.argv[2])
class InterleavingCapture:
    def __init__(self):
        self.writes, self.wire, self.flushes = [], [], 0
    def write(self, value):
        self.writes.append(value)
        self.wire.extend((value, 'ordinary-interleaved-noise\n'))
        return len(value)
    def flush(self):
        self.flushes += 1
def frame(values, interleaved=False):
    scope = {'__builtins__': builtins, **values}
    original = sys.__stdout__
    capture = InterleavingCapture()
    sys.__stdout__ = capture
    try:
        exec(script, scope)
        assert len(capture.writes) == 1, 'a control frame must use one complete-line write'
        assert capture.writes[0].startswith('\n') and capture.writes[0].endswith('\n')
        assert capture.writes[0].count('\n') == 2
        assert capture.flushes == 1, 'both success and error frames must flush'
        return ''.join(capture.wire) if interleaved else capture.writes[0]
    finally:
        sys.__stdout__ = original
def emit(values, interleaved=False):
    sys.stdout.write(frame(values, interleaved))
    sys.stdout.write('ordinary-next-case\n')
base = len(frame({'': 1}).encode('utf-8')) - 2
for target in [cap - 1, cap, cap + 1]:
    values = {'k' * (target - base): 1}
    assert len(frame(values).encode('utf-8')) - 2 == target
    emit(values)
emit({f'v{i:03}': 'x' * 2000 for i in range(140)})
emit({f'v{i:03}': '😀' * 2000 for i in range(23)})
class Controls:
    def __repr__(self): return '\x01' * 2000
emit({f'v{i:03}': Controls() for i in range(30)})
emit({('n' * 9000) + str(i): 1 for i in range(30)})
LongType = type('T' * 9000, (), {'__repr__': lambda self: 'v'})
emit({f'v{i:03}': LongType() for i in range(30)})
emit({'quoted': 'both \' and " quotes', 'text': 'héllo😀'})
emit({'complete_line': 7}, interleaved=True)
class RefusesRepr:
    def __repr__(self): raise RuntimeError('owned evaluation failure')
emit({'broken': RefusesRepr()}, interleaved=True)
class PartialRepr:
    def __init__(self, size, fail): self.size, self.fail = size, fail
    def __repr__(self):
        # Model raw fd output that bypasses the text producer's write count.
        sys.__stdout__.wire.append('P' * self.size)
        if self.fail: raise RuntimeError('owned failure after partial output')
        return 'owned-partial-value'
for size in [23, cap + 257]:
    for fail in [False, True]:
        emit({'noisy': PartialRepr(size, fail)}, interleaved=True)
"#;
        let mut process = std::process::Command::new(binary);
        process.args(["-c", driver, &script, &LINE_CAP.to_string()])
            .stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::inherit());
        let mut child = crate::process::spawn(&mut process).unwrap();
        let mut reader = BufReader::new(child.stdout.take().unwrap());
        for (index, accepted) in [true, false, false, false, false, false, false, false, true].into_iter().enumerate() {
            assert!(read_line_capped(&mut reader, LINE_CAP).unwrap().unwrap().trim_end().is_empty(), "leading separator precedes case {index}");
            let line = read_line_capped(&mut reader, LINE_CAP).unwrap().expect("producer frame");
            let parsed = parse_pdb_locals_reply(line.trim_end(), nonce);
            if accepted {
                assert!(parsed.unwrap().is_some(), "case {index} is a complete supported frame");
            } else {
                assert_eq!(parsed.err().as_deref(), Some("pdb locals protocol: oversized reply"), "case {index}");
            }
            let next = read_line_capped(&mut reader, LINE_CAP).unwrap().unwrap();
            assert_eq!(next.trim_end(), "ordinary-next-case");
        }
        // The capture injects a diagnostic after EVERY producer write. With
        // print(payload), that diagnostic lands before the separately written
        // newline and corrupts JSON; a complete-line write keeps it separate.
        assert!(read_line_capped(&mut reader, LINE_CAP).unwrap().unwrap().trim_end().is_empty());
        let complete = read_line_capped(&mut reader, LINE_CAP).unwrap().unwrap();
        let (locals, _) = parse_pdb_locals_reply(complete.trim_end(), nonce).unwrap().unwrap();
        assert!(locals.iter().any(|value| value.name == "complete_line" && value.value == "7"));
        assert_eq!(read_line_capped(&mut reader, LINE_CAP).unwrap().unwrap().trim_end(), "ordinary-interleaved-noise");
        assert_eq!(read_line_capped(&mut reader, LINE_CAP).unwrap().unwrap().trim_end(), "ordinary-next-case");
        assert!(read_line_capped(&mut reader, LINE_CAP).unwrap().unwrap().trim_end().is_empty());
        let error = read_line_capped(&mut reader, LINE_CAP).unwrap().unwrap();
        assert_eq!(parse_pdb_locals_reply(error.trim_end(), nonce).err().as_deref(), Some("pdb locals evaluation failed"));
        assert_eq!(read_line_capped(&mut reader, LINE_CAP).unwrap().unwrap().trim_end(), "ordinary-interleaved-noise");
        assert_eq!(read_line_capped(&mut reader, LINE_CAP).unwrap().unwrap().trim_end(), "ordinary-next-case");
        for size in [23, LINE_CAP + 257] {
            for fail in [false, true] {
                let junk = read_line_capped(&mut reader, LINE_CAP).unwrap().unwrap();
                assert_eq!(junk.trim_end(), "P".repeat(size.min(LINE_CAP)), "partial noise is drained at its own line fence");
                assert!(parse_pdb_locals_reply(junk.trim_end(), nonce).unwrap().is_none());
                let line = read_line_capped(&mut reader, LINE_CAP).unwrap().unwrap();
                let parsed = parse_pdb_locals_reply(line.trim_end(), nonce);
                if fail {
                    assert_eq!(parsed.err().as_deref(), Some("pdb locals evaluation failed"));
                } else {
                    let (locals, _) = parsed.unwrap().unwrap();
                    assert!(locals.iter().any(|value| value.name == "noisy" && value.value == "owned-partial-value"));
                }
                assert_eq!(read_line_capped(&mut reader, LINE_CAP).unwrap().unwrap().trim_end(), "ordinary-interleaved-noise");
                assert_eq!(read_line_capped(&mut reader, LINE_CAP).unwrap().unwrap().trim_end(), "ordinary-next-case");
            }
        }
        assert!(read_line_capped(&mut reader, LINE_CAP).unwrap().is_none());
        assert!(child.wait_for(Duration::from_secs(5)).unwrap().success());
    }

    #[test]
    fn pdb_prompt_and_crlf_wire_boundaries_preserve_whole_reply_semantics() {
        let nonce = "nonce-for-physical-line-test";
        let marker = pdb_locals_reply_marker(nonce);
        let empty = format!("(Pdb) {marker}{}\r", serde_json::to_string(&vec![["", "int", "1"]]).unwrap());
        for physical_bytes in [LINE_CAP - 1, LINE_CAP, LINE_CAP + 1, LINE_CAP + 2] {
            let name = "n".repeat(physical_bytes - empty.len());
            let frame = format!("(Pdb) {marker}{}\r", serde_json::to_string(&vec![[name.as_str(), "int", "1"]]).unwrap());
            assert_eq!(frame.len(), physical_bytes);
            let wire = format!("{frame}\nnext-line\n");
            let mut reader = BufReader::new(std::io::Cursor::new(wire.as_bytes()));
            let retained = read_line_capped(&mut reader, LINE_CAP).unwrap().unwrap();
            let receiver = pdb_test_receiver(&[retained]);
            let cancel = std::sync::atomic::AtomicBool::new(false);
            let result = receive_pdb_locals(&receiver, &cancel, nonce, &mut VecDeque::new(), Instant::now() + Duration::from_secs(1));
            if physical_bytes <= LINE_CAP + 1 {
                assert!(result.is_ok(), "only CR/prompt overhead reaches the physical fence; complete JSON stays valid");
            } else {
                assert!(result.is_err(), "losing JSON bytes must fail the whole reply");
            }
            assert_eq!(read_line_capped(&mut reader, LINE_CAP).unwrap().as_deref(), Some("next-line"));
        }
    }

    #[test]
    fn pdb_locals_disconnect_timeout_and_stop_are_distinct_errors() {
        let nonce = "nonce-for-test-only";
        let mut tail = VecDeque::new();
        let cancel = std::sync::atomic::AtomicBool::new(false);
        let disconnected = pdb_test_receiver(&[]);
        assert!(receive_pdb_locals(&disconnected, &cancel, nonce, &mut tail, Instant::now() + STEP_TIMEOUT).err().unwrap().contains("disconnected"));
        let (_tx, rx) = mpsc::channel();
        let pending = BoundedRecv { rx, pending: std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0)) };
        assert!(receive_pdb_locals(&pending, &cancel, nonce, &mut tail, Instant::now()).err().unwrap().contains("timed out"));
        cancel.store(true, std::sync::atomic::Ordering::SeqCst);
        assert!(receive_pdb_locals(&pending, &cancel, nonce, &mut tail, Instant::now() + STEP_TIMEOUT).err().unwrap().contains("cancelled by Stop"));
    }

    #[test]
    fn unicode_tail_and_nonzero_mi_exits_are_preserved() {
        for text in ["é","ok😀","界","ascii"] { assert_eq!(decode_output(text.as_bytes(),false),text); }
        assert_eq!(decode_output(&[b'x',0xf0,0x9f],true),"x");
        assert_eq!(mi_exit("reason=\"exited\",exit-code=\"017\""),(true,Some(15)));
        assert_eq!(mi_exit("reason=\"exited\",exit-code=\"bad\""),(true,None));
        assert_eq!(mi_exit("reason=\"breakpoint-hit\""),(false,None));
    }
    #[test]
    fn later_batch_failure_never_returns_a_stale_success() {
        for error in ["injected timeout", "injected interruption", "injected overflow"] {
        let mut calls=0;
        let result=collect_steps(3,|| {calls+=1;if calls==2 {return Err(error.into());}
            Ok(DebugSnapshot {line:Some(1),function:None,locals:Vec::new(),locals_truncated:false,output:String::new(),output_truncated:false,exited:false,exit_code:None,overflow:false})});
        assert_eq!(result.err().as_deref(),Some(error));assert_eq!(calls,2);
        }
        let mut calls = 0;
        let terminal = collect_steps(20, || { calls += 1; Ok(DebugSnapshot {line:None,function:None,locals:Vec::new(),locals_truncated:false,output:String::new(),output_truncated:false,exited:true,exit_code:Some(0),overflow:false}) }).unwrap();
        assert!(terminal.exited); assert_eq!(calls, 1);
    }
    #[test]
    fn receiver_observes_only_its_own_cancellation_token() {
        let (_tx,rx)=mpsc::channel::<()>();
        let receiver=BoundedRecv {rx,pending:std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0))};
        let owner=std::sync::atomic::AtomicBool::new(false);
        assert!(matches!(receiver.recv_sliced(Instant::now(),&owner),RecvOutcome::TimedOut));
        owner.store(true,std::sync::atomic::Ordering::SeqCst);
        assert!(matches!(receiver.recv_sliced(Instant::now()+STEP_TIMEOUT,&owner),RecvOutcome::Interrupted));
    }

    #[test]
    fn pdb_display_tail_marks_only_clipped_lines_and_drains_overflow() {
        let mut tail = VecDeque::new();
        let exact = "x".repeat(PDB_TAIL_BYTES);
        push_pdb_tail(&mut tail, exact.clone());
        assert_eq!(tail[0], exact);

        let prefix = "a".repeat(PDB_TAIL_BYTES - PDB_LINE_TRUNCATED.len() - 1);
        let wide = format!("{prefix}😀{}\nnext\n", "z".repeat(LINE_CAP));
        let mut reader = BufReader::with_capacity(257, wide.as_bytes());
        let mut read = || read_line_capped(&mut reader, PDB_TAIL_BYTES + 1).unwrap();
        push_pdb_tail(&mut tail, read().unwrap());
        assert_eq!(tail.len(), 1);
        assert_eq!(tail[0], format!("{prefix}{PDB_LINE_TRUNCATED}"));
        assert!(tail[0].len() <= PDB_TAIL_BYTES);
        push_pdb_tail(&mut tail, read().unwrap());
        assert_eq!(tail.back().unwrap(), "next");
        assert!(read().is_none());

        let unterminated = format!("{exact}!");
        let mut reader = unterminated.as_bytes();
        push_pdb_tail(&mut tail, read_line_capped(&mut reader, PDB_TAIL_BYTES + 1).unwrap().unwrap());
        assert_eq!(tail[0].len(), PDB_TAIL_BYTES);
        assert!(tail[0].ends_with(PDB_LINE_TRUNCATED));
        assert!(read_line_capped(&mut reader, PDB_TAIL_BYTES + 1).unwrap().is_none());

        tail.clear();
        push_pdb_tail(&mut tail, "a".into());
        push_pdb_tail(&mut tail, "b".repeat(PDB_TAIL_BYTES - 2));
        assert_eq!(tail.len(), 2, "joined lines fit the budget exactly");
    }

    #[test]
    fn pdb_snapshot_combines_streams_with_the_output_budget() {
        let mut output = "o".repeat(OUTPUT_SNAPSHOT_CAP);
        let truncated = append_pdb_output(&mut output, false, vec!["p".repeat(PDB_TAIL_BYTES), "e".repeat(PDB_TAIL_BYTES)]);
        assert!(truncated);
        assert!(output.len() <= OUTPUT_SNAPSHOT_CAP);
        assert!(output.ends_with(OUTPUT_TRUNCATION_MARK));

        let mut short = "out".to_string();
        assert!(!append_pdb_output(&mut short, false, vec!["diag".into()]));
        assert_eq!(short, "out\ndiag");
    }

    #[test]
    fn truncate_tail_bytes_never_splits_a_codepoint() {
        // pass #163 (wave-12 W12-06): a byte cap landing mid-codepoint must walk back to
        // a boundary, not panic (the panic poisoned the pdb session mutex). '😀' is 4
        // bytes — build a string whose cap index falls inside one.
        let mut s = "a".repeat(10) + "😀😀😀";
        let cap = 12; // byte 12 is inside the first emoji (10 a's occupy 0..10)
        assert!(!s.is_char_boundary(cap), "the test cap must land mid-codepoint");
        truncate_tail_bytes(&mut s, cap);
        assert!(s.len() <= cap);
        assert!(s.is_char_boundary(s.len()));
        assert_eq!(s, "a".repeat(10), "walked back to the boundary before the emoji");

        let mut small = "héllo".to_string(); // under the cap → untouched
        truncate_tail_bytes(&mut small, 100);
        assert_eq!(small, "héllo");

        let mut exact = "abcd".to_string(); // exactly at a boundary → kept whole
        truncate_tail_bytes(&mut exact, 4);
        assert_eq!(exact, "abcd");
    }

    #[test]
    fn next_queued_stop_skips_notifications_to_the_real_stop() {
        // pass #163 (wave-12 W12-19): transact() queues every async event before the exec
        // result token. wait_stopped must drain to the *stopped, not hand snapshot() the
        // first =thread-*/=library-loaded/*running notification (the desync).
        let mut q: VecDeque<String> = VecDeque::new();
        q.push_back("=thread-group-started,id=\"i1\",pid=\"123\"".into());
        q.push_back("=library-loaded,id=\"1\",target-name=\"ntdll.dll\"".into());
        q.push_back("*running,thread-id=\"all\"".into());
        q.push_back("*stopped,reason=\"breakpoint-hit\",bkptno=\"1\",frame={func=\"main\"}".into());
        q.push_back("=thread-selected,id=\"2\"".into());
        let got = next_queued_stop(&mut q);
        assert_eq!(got.as_deref(), Some("*stopped,reason=\"breakpoint-hit\",bkptno=\"1\",frame={func=\"main\"}"));
        // the stop and everything before it are consumed; the trailing notification stays
        // for the next op (it is not a stop, so it must not be returned ahead of one).
        assert_eq!(q.len(), 1);
        assert_eq!(q.front().map(|s| s.as_str()), Some("=thread-selected,id=\"2\""));

        // a queue with no stop drains to None (the caller then reads the engine stream)
        let mut none: VecDeque<String> = VecDeque::new();
        none.push_back("*running,thread-id=\"all\"".into());
        none.push_back("=breakpoint-modified,bkpt={number=\"1\"}".into());
        assert_eq!(next_queued_stop(&mut none), None);
        assert!(none.is_empty());

        // an empty queue is None
        assert_eq!(next_queued_stop(&mut VecDeque::new()), None);

        // the exit stop is a *stopped record too — it must be returned, not skipped
        let mut exit: VecDeque<String> = VecDeque::new();
        exit.push_back("*stopped,reason=\"exited-normally\"".into());
        assert_eq!(next_queued_stop(&mut exit).as_deref(), Some("*stopped,reason=\"exited-normally\""));
    }

    // pass #143 (self-sweep F3): the watcher's live poll → escalate → kill path. A
    // sacrificial real child (ping) plays the engine; the test grows the watched file
    // past the 32 MiB cap and asserts the flag raises AND the child tree dies.
    // (The full gdb-integrated smoke — an infinite printer through start_gdb — is
    // BLOCKED ON THIS BOX right now, not by delcc: the box runs Windhawk, whose
    // injected windhawk.dll acts as a second debugger in the inferior — under gdb,
    // every `continue` re-fires the entry breakpoint at the same address without
    // executing anything (raw-MI-verified: breakpoint times="2", same PC, empty
    // redirection file). delcc's own step/continue is equally affected on this box
    // until Windhawk excludes delcc/gdb/the compiler — recorded in the sweep doc.)
    #[cfg(windows)]
    #[test]
    fn output_watcher_kills_the_engine_tree_at_the_cap() {
        use std::io::Write;
        use std::sync::atomic::{AtomicBool, Ordering};
        let dir = std::env::temp_dir().join(format!("delcc-w8-08b-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let out = dir.join("stdout.txt");
        std::fs::write(&out, "").unwrap();
        let mut command=crate::cph::new_cmd("cmd");
        command.args(["/c","ping","-n","60","127.0.0.1"]).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
        let (mut child,job)=crate::cph::spawn_tracked_suspended(&mut command,None).expect("the sacrificial engine spawns in an owned Job");
        let job=job.expect("owned test tree Job");
        let pid = child.id();
        let overflow = std::sync::Arc::new(AtomicBool::new(false));
        let shutdown = std::sync::Arc::new(AtomicBool::new(false));
        let watched_job=job.clone();
        spawn_output_watcher(out.clone(), pid, overflow.clone(), shutdown.clone(),Box::new(move ||watched_job.terminate()));
        // grow the watched file past the 32 MiB cap — the watcher's next poll kills
        let mut f = std::fs::OpenOptions::new().append(true).open(&out).unwrap();
        let chunk = vec![b'x'; 1024 * 1024];
        for _ in 0..34 {
            let _ = f.write_all(&chunk);
        }
        drop(f);
        let deadline = Instant::now() + Duration::from_secs(8);
        let (mut dead, mut flagged) = (false, false);
        while Instant::now() < deadline {
            flagged = overflow.load(Ordering::SeqCst);
            if matches!(child.try_wait(), Ok(Some(_))) {
                dead = true;
                break;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        shutdown.store(true, Ordering::SeqCst);
        let _=job.terminate(); drop(job);
        let _ = child.kill();
        let _ = child.wait();
        let _ = std::fs::remove_dir_all(&dir);
        assert!(flagged, "the watcher raised the overflow flag");
        assert!(dead, "the engine tree was killed within the poll window");
    }

    // pass #145 (wave-9 W9-01): the gdb lane's stdout.txt only appears when the
    // inferior starts — the watcher must ride out the first NotFound ticks and still
    // kill at the cap once the file exists. (Pre-#145 the watcher retired on ANY
    // metadata error: a slow gdb boot silently disarmed the 32 MiB guard for the
    // whole session. The pre-create in start_gdb closes the race; the bounded
    // not-yet grace is the belt to that brace, and this test locks it.)
    #[cfg(windows)]
    #[test]
    fn output_watcher_survives_a_late_file_and_still_kills_at_the_cap() {
        use std::io::Write;
        use std::sync::atomic::{AtomicBool, Ordering};
        let dir = std::env::temp_dir().join(format!("delcc-w9-01-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let out = dir.join("stdout.txt");
        let mut command=crate::cph::new_cmd("cmd");
        command.args(["/c","ping","-n","60","127.0.0.1"]).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
        let (mut child,job)=crate::cph::spawn_tracked_suspended(&mut command,None).expect("the sacrificial engine spawns in an owned Job");
        let job=job.expect("owned test tree Job");
        let pid = child.id();
        let overflow = std::sync::Arc::new(AtomicBool::new(false));
        let shutdown = std::sync::Arc::new(AtomicBool::new(false));
        let watched_job=job.clone();
        spawn_output_watcher(out.clone(), pid, overflow.clone(), shutdown.clone(),Box::new(move ||watched_job.terminate()));
        // the file does not exist yet — two-plus watcher ticks ride out the gap
        assert!(!out.exists());
        std::thread::sleep(Duration::from_millis(1200));
        assert!(!overflow.load(Ordering::SeqCst), "no flag before the file exists");
        // the inferior "starts": the file appears and grows past the cap
        let mut f = std::fs::OpenOptions::new().create(true).append(true).open(&out).unwrap();
        let chunk = vec![b'x'; 1024 * 1024];
        for _ in 0..34 {
            let _ = f.write_all(&chunk);
        }
        drop(f);
        let deadline = Instant::now() + Duration::from_secs(8);
        let (mut dead, mut flagged) = (false, false);
        while Instant::now() < deadline {
            flagged = overflow.load(Ordering::SeqCst);
            if matches!(child.try_wait(), Ok(Some(_))) {
                dead = true;
                break;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        shutdown.store(true, Ordering::SeqCst);
        let _=job.terminate(); drop(job);
        let _ = child.kill();
        let _ = child.wait();
        let _ = std::fs::remove_dir_all(&dir);
        assert!(flagged, "the watcher raised the overflow flag after the late file");
        assert!(dead, "the engine tree was killed within the poll window");
    }

    #[test]
    fn sibling_gdb_consent_follows_compiler_provenance() {
        // pass #142 (wave-8 W8-06): the sibling candidate is auto-trusted ONLY for a
        // trusted-installation compiler; otherwise it rides the same consent gate as
        // the PATH class — BEFORE its version probe may execute. Structural check with
        // a consent closure recording calls: the sibling exists on disk as a text file
        // (its probe fails to spawn, but consent is consulted before any probe).
        let dir = std::env::temp_dir().join(format!("delcc-w8-06-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let compiler = dir.join("g++.exe");
        std::fs::write(&compiler, b"not a real compiler").unwrap();
        let sibling = dir.join("gdb.exe");
        std::fs::write(&sibling, b"not a real gdb").unwrap();
        let sibling_str = sibling.to_string_lossy().to_string();
        let asked: std::cell::RefCell<Vec<String>> = std::cell::RefCell::new(Vec::new());
        let cancel = std::sync::atomic::AtomicBool::new(false);
        let count = |p: &str, _: &std::sync::atomic::AtomicBool| {
            asked.borrow_mut().push(p.to_string());
            crate::cph::DebuggerConsent::Approved
        };
        let _ = find_gdb_from_candidates(vec![(sibling.clone(),true)], true, &cancel, &count, &|_|None);
        assert!(
            !asked.borrow().iter().any(|p| p == &sibling_str),
            "a trusted compiler's sibling is auto-trusted — consent is never consulted"
        );
        let _ = find_gdb_from_candidates(vec![(sibling.clone(),true)], false, &cancel, &count, &|_|None);
        assert!(
            asked.borrow().iter().any(|p| p == &sibling_str),
            "the sibling of an untrusted compiler rides the consent gate"
        );
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn gdb_start_cancellation_after_consent_never_probes_candidate() {
        let dir = std::env::temp_dir().join(format!("delcc-cancel-consent-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let candidate = dir.join("gdb.exe");
        std::fs::write(&candidate, b"owned fixture").unwrap();
        let cancel = std::sync::atomic::AtomicBool::new(false);
        let consent = |_: &str, cancel: &std::sync::atomic::AtomicBool| {
            cancel.store(true, std::sync::atomic::Ordering::SeqCst);
            crate::cph::DebuggerConsent::Approved
        };
        let probed = std::cell::Cell::new(false);
        let probe = |_: &str| {
            probed.set(true);
            Some((true, "GNU gdb (GDB) 14.2".into()))
        };
        let result = find_gdb_from_candidates(vec![(candidate, false)], false, &cancel, &consent, &probe);
        assert!(result.unwrap_err().contains("cancelled"));
        assert!(!probed.get(), "Stop after consent must prevent the candidate version probe");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn gdb_start_cancellation_during_probe_cannot_publish_candidate() {
        let dir = std::env::temp_dir().join(format!("delcc-cancel-probe-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let candidate = dir.join("gdb.exe");
        std::fs::write(&candidate, b"owned fixture").unwrap();
        let cancel = std::sync::atomic::AtomicBool::new(false);
        let consent = |_: &str, _: &std::sync::atomic::AtomicBool| crate::cph::DebuggerConsent::Approved;
        let probe = |_: &str| {
            cancel.store(true, std::sync::atomic::Ordering::SeqCst);
            Some((true, "GNU gdb (GDB) 14.2".into()))
        };
        let result = find_gdb_from_candidates(vec![(candidate, false)], false, &cancel, &consent, &probe);
        assert!(result.unwrap_err().contains("cancelled"));
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn unavailable_consent_host_fails_closed_without_probing() {
        let dir = std::env::temp_dir().join(format!("delcc-consent-unavailable-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let candidate = dir.join("gdb.exe");
        std::fs::write(&candidate, b"owned fixture").unwrap();
        let cancel = std::sync::atomic::AtomicBool::new(false);
        let consent = |_: &str, _: &std::sync::atomic::AtomicBool| crate::cph::DebuggerConsent::Unavailable;
        let probed = std::cell::Cell::new(false);
        let probe = |_: &str| {
            probed.set(true);
            Some((true, "GNU gdb (GDB) 14.2".into()))
        };
        let result = find_gdb_from_candidates(vec![(candidate, false)], false, &cancel, &consent, &probe);
        assert!(result.unwrap_err().contains("could not be opened"));
        assert!(!probed.get());
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn gdb_candidates_mark_path_entries_untrusted() {
        // pass #129 (attack-surface A3 symmetry) + #142 (W8-06): sibling-of-compiler
        // candidates carry the SIBLING class (auto-trusted only for a trusted-install
        // compiler — see sibling_gdb_consent_follows_compiler_provenance); every
        // PATH-derived candidate is the untrusted class that rides the consent gate
        // before its version probe may execute it.
        let cands = find_gdb_candidates("/opt/tc/bin/g++");
        assert!(cands.len() >= 4, "two sibling candidates plus at least one PATH pair");
        assert!(cands[0].1 && cands[1].1, "the sibling pair is the trusted class");
        assert!(
            cands.iter().skip(2).all(|(_, trusted)| !*trusted),
            "everything after the sibling pair is PATH-derived and untrusted"
        );
        // a bare compiler name has no real sibling dir — the CWD-relative pair is skipped
        let bare = find_gdb_candidates("g++");
        assert!(
            bare.iter().all(|(_, trusted)| !*trusted),
            "no trusted candidates without a real compiler directory"
        );
        // (the refusal naming itself rides find_gdb's existing probed-list error — same
        // channel as the version failures; the consent gate deciding BEFORE any probe is
        // the property that matters here, and it is structural: consent is consulted
        // before new_cmd in find_gdb's loop)
    }

    #[test]
    fn mi_parses_breakpoint_stop_with_nested_frame() {
        // verbatim from the 2026-10-31 probe (gdb 14.2, *stopped on main)
        let raw = r#"reason="breakpoint-hit",disp="keep",bkptno="1",frame={addr="0x0040147b",func="main",args=[],file="t.cpp",fullname="D:\\txploitd\\probe gdb\\t.cpp",line="5",arch="i386"},thread-id="1",stopped-threads="all""#;
        let v = parse_mi(raw).expect("parses");
        assert_eq!(v.get("reason").and_then(|r| r.as_str()), Some("breakpoint-hit"));
        let frame = v.get("frame").expect("frame");
        assert_eq!(frame.get("func").and_then(|f| f.as_str()), Some("main"));
        assert_eq!(frame.get("line").and_then(|l| l.as_str()), Some("5"));
        // the fullname's MI escapes unescape: `\\` -> `\` (and the space survives verbatim)
        assert_eq!(
            frame.get("fullname").and_then(|f| f.as_str()),
            Some(r"D:\txploitd\probe gdb\t.cpp")
        );
    }

    #[test]
    fn mi_parses_variables_list_with_escaped_quotes() {
        let raw = r#"variables=[{name="s",type="std::string",value="{\"_M_p\": \"hi there\"}"},{name="x",type="int",value="3"}]"#;
        let v = parse_mi(raw).expect("parses");
        let vars = v.get("variables").and_then(|v| v.as_list()).expect("list");
        assert_eq!(vars.len(), 2);
        assert_eq!(vars[0].get("name").and_then(|n| n.as_str()), Some("s"));
        assert_eq!(vars[1].get("value").and_then(|v| v.as_str()), Some("3"));
    }

    #[test]
    fn mi_rejects_garbage_and_partial() {
        assert!(parse_mi(r#"frame={line="5""#).is_none()); // unterminated
        assert!(parse_mi(r#"frame={line=}"#).is_none()); // valueless
        assert!(parse_mi("plain").is_none());
    }

    #[test]
    fn mi_nesting_is_bounded_before_recursive_tree_construction() {
        let nested_lists = |depth: usize| format!("{}\"leaf\"{}", "[".repeat(depth), "]".repeat(depth));
        assert!(parse_mi(&nested_lists(MI_MAX_DEPTH)).is_some());
        assert!(parse_mi(&nested_lists(MI_MAX_DEPTH + 1)).is_none());

        let nested_tuples = |depth: usize| {
            let mut value = "\"leaf\"".to_string();
            for _ in 0..depth {
                value = format!("{{value={value}}}");
            }
            value
        };
        assert!(parse_mi(&nested_tuples(MI_MAX_DEPTH)).is_some());
        assert!(parse_mi(&nested_tuples(MI_MAX_DEPTH + 1)).is_none());

        let hostile = format!("{}{}", "[".repeat(100_000), "]".repeat(100_000));
        std::thread::Builder::new()
            .stack_size(128 * 1024)
            .spawn(move || assert!(parse_mi(&hostile).is_none()))
            .expect("spawn small-stack parser regression")
            .join()
            .expect("depth rejection must not abort the parser thread");
    }

    #[test]
    fn gdb_version_gate_reads_both_real_lines() {
        assert_eq!(parse_gdb_version("GNU gdb (GDB) 7.6.1"), Some((7, "7.6.1".into())));
        assert_eq!(
            parse_gdb_version("GNU gdb (GDB for MinGW-W64 x86_64, built by Brecht Sanders, r8) 14.2"),
            Some((14, "14.2".into()))
        );
        assert_eq!(parse_gdb_version("gdb: command not found"), None);
        assert_eq!(parse_gdb_version(""), None);
    }

    #[test]
    fn run_command_quotes_and_forwardslashes() {
        let cmd = build_run_command(Path::new(r"C:\Users\Son Vjp Pro\Temp\stdin.txt"), Path::new(r"C:\Users\Son Vjp Pro\Temp\stdout.txt"));
        assert_eq!(
            cmd,
            r#"run < "C:/Users/Son Vjp Pro/Temp/stdin.txt" > "C:/Users/Son Vjp Pro/Temp/stdout.txt""#
        );
    }

    #[test]
    fn pdb_location_parses_prompts_parens_and_funcs() {
        // verbatim shapes: the prompt can head the line (it prints without a newline),
        // the temp path can contain parens itself, the func varies (<module>, main, …)
        assert_eq!(parse_pdb_location("(Pdb) > D:/t/main.py(12)<module>()"), Some((12, Some("<module>".into()))));
        assert_eq!(parse_pdb_location("> C:/Users/x (x86)/Temp/main.py(7)main()"), Some((7, Some("main".into()))));
        assert_eq!(parse_pdb_location("> D:/t/main.py(3)main()"), Some((3, Some("main".into()))));
        assert_eq!(parse_pdb_location("(Pdb) (Pdb) > D:/t/main.py(1)<module>()"), Some((1, Some("<module>".into()))));
        assert_eq!(parse_pdb_location("garbage"), None);
        assert_eq!(parse_pdb_location("> D:/t/main.py(main)<module>()"), None);
    }

    #[test]
    fn pdb_wrapper_separates_control_output_and_diagnostics() {
        let nonce = "nonce-for-test-only";
        let script = pdb_wrapper_script(Path::new(r"D:\t\d\main.py"), Path::new(r"D:\t\d\stdin.txt"), Path::new(r"D:\t\d\stdout.txt"), nonce);
        assert!(script.contains(r#"_t = "D:/t/d/main.py""#));
        assert!(script.contains(r#"sys.stdin = open("D:/t/d/stdin.txt""#));
        assert!(script.contains(r#"_out_raw = open("D:/t/d/stdout.txt""#));
        assert!(script.contains("write_through=True"));
        assert!(script.contains("_DelccPdb(stdin=sys.__stdin__, stdout=sys.__stdout__)"));
        assert!(script.contains("sys.__stdout__.write(record)"));
        assert!(script.contains("_d.reset()\n_d.set_step()"));
        assert!(script.contains(&pdb_stop_marker(nonce)));
        assert!(script.contains(r#""__name__": "__main__""#));
        assert!(!script.contains("_runscript"));
    }

    #[test]
    fn pdb_stop_frames_require_nonce_and_bind_location_atomically() {
        let nonce = "session-nonce";
        let other = "other-session";
        assert_eq!(parse_pdb_stop_frame("> D:/draft.py(999)fake()", nonce), None);
        assert_eq!(parse_pdb_stop_frame(&format!("{} > D:/draft.py(999)fake()", pdb_stop_marker(other)), nonce), None);
        assert_eq!(parse_pdb_stop_frame(&format!("{} > (7)main()", pdb_stop_marker(nonce)), nonce), Some((7, Some("main".into()))));
        assert_eq!(parse_pdb_stop_frame(&pdb_stop_marker(nonce), nonce), None);
        assert!(parse_pdb_locals_reply(&format!("{}[[\"fake\",\"int\",\"9\"]]", pdb_locals_reply_marker(other)), nonce).unwrap().is_none());
        assert_eq!(parse_pdb_locals_reply(&format!("{}[[\"real\",\"int\",\"7\"]]", pdb_locals_reply_marker(nonce)), nonce).unwrap().unwrap().0[0].name, "real");
    }

    #[test]
    fn mi_console_escape_keeps_the_string_whole() {
        // pass #126: the console command's inner quotes ended the MI string early —
        // gdb parsed `run < ` and answered "Problem parsing arguments" (live repro);
        // escaped, the whole `run < "…" > "…"` reaches gdb's console parser intact
        let cmd = build_run_command(Path::new(r"D:\t\d\stdin.txt"), Path::new(r"D:\t\d\stdout.txt"));
        assert_eq!(cmd, r#"run < "D:/t/d/stdin.txt" > "D:/t/d/stdout.txt""#);
        let escaped = mi_escape_console(&cmd);
        assert_eq!(escaped, r#"run < \"D:/t/d/stdin.txt\" > \"D:/t/d/stdout.txt\""#);
        let line = format!("-interpreter-exec console \"{escaped}\"");
        assert_eq!(line.matches('"').count() % 2, 0, "the MI string must stay balanced");
    }

    #[test]
    fn classify_reads_results_events_and_prompts() {
        // tokenless class record
        match classify("^done,frame={line=\"5\"}") {
            LineKind::Result(None, class, values) => {
                assert_eq!(class, "done");
                assert_eq!(values, "frame={line=\"5\"}");
            }
            _ => panic!("result misclassified"),
        }
        // the token PRECEDES the caret — the shape the reader thread actually sees
        match classify("12^done,frame={line=\"5\"}") {
            LineKind::Result(Some(12), class, values) => {
                assert_eq!(class, "done");
                assert_eq!(values, "frame={line=\"5\"}");
            }
            _ => panic!("tokened result misclassified"),
        }
        match classify("3^error,msg=\"no main\"") {
            LineKind::Result(Some(3), class, _) => assert_eq!(class, "error"),
            _ => panic!("error record misclassified"),
        }
        match classify("^running") {
            LineKind::Result(None, class, values) => {
                assert_eq!(class, "running");
                assert_eq!(values, "");
            }
            _ => panic!("running misclassified"),
        }
        match classify("*stopped,reason=\"exited-normally\"") {
            LineKind::Event(raw) => assert!(raw.starts_with("*stopped")),
            _ => panic!("event misclassified"),
        }
        assert!(matches!(classify("(gdb)"), LineKind::Other));
        assert!(matches!(classify("=thread-group-started,id=\"i1\""), LineKind::Other));
        assert!(matches!(classify("~\"Reading symbols\""), LineKind::Other));
        assert!(matches!(classify("&\"warning: ...\""), LineKind::Other));
    }
}
