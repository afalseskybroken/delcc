// delcc-app/src-tauri/src/cph.rs
// Local Competitive Programming Helper: detect what's on PATH, compile the editor's
// current source, run it against test cases the user typed in, time-limit it, diff
// it client-side. There is no way to pull real judge test data through the contract
// (confirmed — see SHIP_TO_CLAUDE.md), so this never touches the network. Since pass
// #159 the RUN of untrusted contest code is sandboxed (a restricted-token launcher,
// LOW integrity, fail-closed — see `capture` and restrict.rs); the compile step runs
// trusted toolchains unwrapped. Defense-in-depth, not a security boundary: still your
// code on your machine, same trust level as running the file yourself in a terminal.
//
// pass #11 (Claude): serde output is snake_case again (the TS side has always read
// snake_case — see transport.ts), commands are async so the UI thread is never the
// one waiting on a compiler, and `cph_compile` / `cph_stop` exist. One job at a time:
// the single `active` slot in `CphState` is what Stop addresses.

use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet, hash_map::DefaultHasher};
use std::fs;
use std::hash::{Hash, Hasher};
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, ExitStatus, Stdio};
use crate::process::ManagedChild as Child;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::mpsc;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

#[cfg(windows)]
pub(crate) fn new_cmd(bin: &str) -> Command {
    use std::os::windows::process::CommandExt;
    let mut c = Command::new(bin);
    c.creation_flags(0x08000000); // CREATE_NO_WINDOW — else every run flashes a console
    c
}
#[cfg(not(windows))]
pub(crate) fn new_cmd(bin: &str) -> Command {
    Command::new(bin)
}

/// Kills `pid` and every descendant. `Child::kill` only ever reaches the direct child, so a
/// `java`/`python` launcher, a shell-out, or a user program that forked would survive a timeout
/// or a Stop press and keep the stdout pipe open (which also wedges the reader threads).
/// Windows: `taskkill /T /F` (argv only, no shell). Elsewhere: the child was started as its own
/// process group leader (see `capture`), so a negative pid addresses the whole group.
pub(crate) fn kill_tree(pid: u32) {
    let _ = kill_tree_reported(pid);
}

/// SW-N3: the kill outcome surfaced — true when the taskkill spawned and exited
/// successfully; false on the launch or status failure (the caller retries).
pub(crate) fn kill_tree_reported(pid: u32) -> bool {
    #[cfg(windows)]
    {
        // pass #154 (wave-9 adjudication): taskkill by ABSOLUTE path. Rust's Windows
        // executable lookup starts in the app's own directory, so a planted
        // taskkill.exe beside delcc.exe would run instead of the system one. The
        // planted-file class is already "control of the install dir", but the system
        // path is free: System32 first, the bare name only if SystemRoot is unset.
        let sys = std::env::var_os("SystemRoot")
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|| std::path::PathBuf::from("C:\\Windows"));
        let tk = sys.join("System32").join("taskkill.exe");
        let mut c = if tk.is_file() { new_cmd(tk.to_string_lossy().as_ref()) } else { new_cmd("taskkill") };
        c.args(["/PID", &pid.to_string(), "/T", "/F"]).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
        // SW-N3 (the wave-16 adjudication): the taskkill result is checked — the
        // caller decides the fallback instead of a failed kill retiring silently.
        match crate::process::status(&mut c, Duration::from_secs(2)) {
            Ok(st) if st.success() => true,
            Ok(st) => {
                eprintln!("delcc cph: taskkill /PID {pid} exited {}", st.code().unwrap_or(-1));
                false
            }
            Err(e) => {
                eprintln!("delcc cph: taskkill spawn failed: {e}");
                false
            }
        }
    }
    #[cfg(not(windows))]
    {
        let mut c = Command::new("kill");
        c.args(["-KILL", "--", &format!("-{pid}")]).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
        crate::process::status(&mut c, Duration::from_secs(2)).map(|s| s.success()).unwrap_or(false)
    }
}

// ---------- lane 1: Windows Job Object memory cap (`job-mem-cap`, DEFAULT since pass #49) ----------
// FFI VERIFIED on the Windows box (2026-10-26): compiles clean, attach/peak/limit paths
// exercised by the pass-30 memory UI. Default-on so shipped builds enforce the advertised
// caps, and KILL_ON_JOB_CLOSE reaps any process that somehow survived kill_tree.
//
// Bonus the lane didn't ask for but falls out of doing this properly: KILL_ON_JOB_CLOSE
// means dropping the Job terminates the whole process tree, not just the direct child —
// closes the long-standing "child survives kill()" gap (a `go run` or shelled-out compiler
// spawning a grandchild previously could outlive `child.kill()`).
#[cfg(windows)]
pub(crate) mod job {
    use std::ffi::c_void;
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
        QueryInformationJobObject, SetInformationJobObject, TerminateJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
        JOB_OBJECT_LIMIT_JOB_MEMORY, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };

    struct JobHandle(HANDLE);
    unsafe impl Send for JobHandle {}
    unsafe impl Sync for JobHandle {}
    #[derive(Clone)]
    pub struct Job(std::sync::Arc<JobHandle>);

    impl Job {
        // Best-effort only: any failure here just means no cap this run — same as before this lane.
        pub fn attach(child: &std::process::Child, memory_limit_mb: u64) -> Option<Job> {
            Self::attach_with(child, Some(memory_limit_mb))
        }
        // pass #106: KILL_ON_JOB_CLOSE only — the debugger's gdb+inferior tree must die with
        // delcc, but a debug run must NOT inherit the run memory cap (a heap-hungry program
        // is exactly when you step through it).
        pub fn track(child: &std::process::Child) -> Option<Job> {
            Self::attach_with(child, None)
        }
        fn attach_with(child: &std::process::Child, memory_limit_mb: Option<u64>) -> Option<Job> {
            let memory_limit_mb=memory_limit_mb.filter(|_|cfg!(feature="job-mem-cap"));
            unsafe {
                let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
                if job.is_null() { // windows-sys ≥0.52: HANDLE is a *mut c_void, not an isize — no == 0
                    return None;
                }
                let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
                info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
                    | memory_limit_mb.map(|_| JOB_OBJECT_LIMIT_JOB_MEMORY).unwrap_or(0);
                info.JobMemoryLimit = memory_limit_mb.map(|mb| (mb as usize).saturating_mul(1024 * 1024)).unwrap_or(0);
                let ok = SetInformationJobObject(
                    job,
                    JobObjectExtendedLimitInformation,
                    &info as *const _ as *const c_void,
                    std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
                );
                if ok == 0 {
                    CloseHandle(job);
                    return None;
                }
                let proc_handle = child.as_raw_handle() as HANDLE;
                let ok = AssignProcessToJobObject(job, proc_handle);
                if ok == 0 {
                    CloseHandle(job);
                    return None;
                }
                Some(Job(std::sync::Arc::new(JobHandle(job))))
            }
        }

        // Peak committed memory the job ever reported, in bytes. None if the query failed.
        pub fn terminate(&self)->bool { unsafe { TerminateJobObject(self.0.0, 1)!=0 } }
        pub fn peak_bytes(&self) -> Option<u64> {
            unsafe {
                let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
                let mut returned: u32 = 0;
                let ok = QueryInformationJobObject(
                    self.0.0,
                    JobObjectExtendedLimitInformation,
                    &mut info as *mut _ as *mut c_void,
                    std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
                    &mut returned,
                );
                if ok == 0 {
                    return None;
                }
                Some(info.PeakJobMemoryUsed as u64)
            }
        }
    }

    impl Drop for JobHandle {
        fn drop(&mut self) {
            // KILL_ON_JOB_CLOSE: this also reaps any surviving descendant processes.
            unsafe {
                CloseHandle(self.0);
            }
        }
    }
}

// pass #142 (wave-8 W8-10): the spawn-to-assign window is CLOSED. A child spawned
// normally can fork a descendant BEFORE AssignProcessToJobObject runs — that descendant
// is never in the job, so the memory cap and KILL_ON_JOB_CLOSE do not reach it. The
// child is now created SUSPENDED (its single initial thread never runs), assigned, and
// only then resumed; anything it spawns from its first instruction onward inherits the
// job. A failed resume is fatal to the run (killed + error) rather than a silent hang.
#[cfg(windows)]
pub(crate) fn spawn_suspended(cmd: &mut Command) -> std::io::Result<Child> {
    use std::os::windows::process::CommandExt;
    // CREATE_NO_WINDOW (the new_cmd default, re-applied) | CREATE_SUSPENDED
    cmd.creation_flags(0x0800_0000 | 0x0000_0004);
    crate::process::spawn(cmd)
}

#[cfg(windows)]
pub(crate) fn resume_process(pid: u32) -> bool {
    use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Thread32First, Thread32Next, TH32CS_SNAPTHREAD, THREADENTRY32,
    };
    use windows_sys::Win32::System::Threading::{OpenThread, ResumeThread, THREAD_SUSPEND_RESUME};
    unsafe {
        let snap: HANDLE = CreateToolhelp32Snapshot(TH32CS_SNAPTHREAD, 0);
        // pass #156 (wave-11 W11-L03): the documented failure sentinel is
        // INVALID_HANDLE_VALUE (-1), not null — the null check alone let an invalid
        // handle reach Thread32First and get closed below.
        if snap.is_null() || snap as usize == usize::MAX {
            return false;
        }
        let mut entry: THREADENTRY32 = std::mem::zeroed();
        entry.dwSize = std::mem::size_of::<THREADENTRY32>() as u32;
        let mut resumed = false;
        if Thread32First(snap, &mut entry) != 0 {
            loop {
                if entry.th32OwnerProcessID == pid {
                    // a CREATE_SUSPENDED process owns exactly one thread — its entry
                    let h: HANDLE = OpenThread(THREAD_SUSPEND_RESUME, 0, entry.th32ThreadID);
                    if !h.is_null() {
                        // pass #145 (wave-9 W9-02): ResumeThread reports failure as
                        // u32::MAX — a failed resume used to be reported as success and
                        // the child sat suspended until the run timeout (the honest
                        // kill-and-error path in spawn_tracked_suspended never fired).
                        if ResumeThread(h) != u32::MAX {
                            resumed = true;
                        }
                        CloseHandle(h);
                        break;
                    }
                }
                if Thread32Next(snap, &mut entry) == 0 {
                    break;
                }
            }
        }
        CloseHandle(snap);
        resumed
    }
}

// Spawn + job assignment in the W8-10 order (suspended → assign → resume), shared by
// the memory-capped run path and the debug engines' tracked spawns.
#[cfg(windows)]
pub(crate) fn spawn_tracked_suspended(
    cmd: &mut Command,
    memory_limit_mb: Option<u64>,
) -> Result<(Child, Option<job::Job>), String> {
    let mut child = spawn_suspended(cmd).map_err(|e| e.to_string())?;
    let job = match memory_limit_mb {
        Some(mb) => job::Job::attach(&child, mb),
        None => job::Job::track(&child),
    };
    // pass #156 (wave-11 W11-02): attachment failure is FAIL-CLOSED. A None here
    // means Job creation, limit setting, or assignment failed — resuming anyway ran
    // the child without the promised memory cap or kill-on-close containment (the
    // spawn-to-assign race fix only holds when assignment SUCCEEDS). Kill and reap
    // the still-suspended child; user code never runs uncontained.
    let job = match job {
        Some(j) => Some(j),
        None => {
            let _ = child.kill();
            let _ = child.wait();
            return Err("job assignment failed — the run was refused uncontained".into());
        }
    };
    if !resume_process(child.id()) {
        let _ = child.kill();
        let _ = child.wait();
        return Err("resume after job assignment failed".into());
    }
    Ok((child, job))
}

// ---------- shared state: one active job, one cached build ----------

const COMPILE_LIMIT: Duration = Duration::from_secs(120);
const LOG_CAP: usize = 64 * 1024;
// Execution data and display data have different bounds. Verdicts use complete
// output up to this limit; exceeding it is an explicit RE, never a clipped WA.
const OUTPUT_CAP: usize = 1024 * 1024; // per stream, for compilers as well as programs
const OUTPUT_LIMIT_MESSAGE: &str = "output limit exceeded (1048576 bytes per stream or output file)";
// pass #163 (wave-12 W12-16): source and expected-output bounds, enforced Rust-side in
// every lane (run/compile/debug). The frontend clamps are UI politeness, not a boundary
// — the same doctrine as the #158 C8 run caps. A draft is KBs; 1 MiB is generous headroom
// and matches OUTPUT_CAP (expected output beyond the stdout cap could never AC anyway).
const MAX_SOURCE: usize = 1024 * 1024;
const MAX_EXPECTED: usize = 1024 * 1024;
const PIPE_POLL: Duration = Duration::from_millis(5);

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner()) // a panicked job must never brick Stop
}

struct ActiveJob {
    id: u64,
    cancel: Arc<AtomicBool>,
    debug_request: Option<String>,
    is_debug: bool,
    pid: AtomicU32, // 0 = nothing running right now
}

struct Build {
    key: u64,      // hash(lang, binary, source) — a Run on unchanged source skips the compiler
    tmp: PathBuf,  // build dir, removed when replaced or on app exit
    artifact: PathBuf, // must still exist for the entry to count as a hit
    log: String,
}

#[derive(Default)]
pub(crate) struct Inner {
    active: Mutex<Option<Arc<ActiveJob>>>,
    cache: Mutex<Option<Build>>,
    allowed: Mutex<AllowedBinaries>, // pass #78: the exec allowlist, see validate_binary
    persist_dir: Mutex<Option<PathBuf>>, // pass #96: where the override registry lives
    detect_cache: Mutex<Option<(std::time::Instant, Vec<Toolchain>)>>, // pass #129 (A5): the 60 s detection TTL
    cancelled_debug: Mutex<HashMap<String, Instant>>,
    detect_gate: tauri::async_runtime::Mutex<()>, // pass #141 (W8-L01): concurrent detections coalesce here
}

// pass #78 (Sonnet S1 leg 2): what `cph_run`/`cph_compile` may execute.
// (a) the fixed candidate names the detector probes, (b) the toolchains the last
// cph_detect actually answered with, (c) paths the user registered through Settings
// (mirrored into the shell via `cph_set_override` — localStorage alone is
// webview-writable, so it cannot be trusted from here). Everything else is rejected
// before any process is touched.
#[derive(Default)]
struct AllowedBinaries {
    detected: HashMap<String, HashSet<String>>, // lang_key -> binaries the detector answered with
    // pass #142 (wave-8 W8-06): binaries the detector probed WITHOUT any consent — the
    // trusted-installation class (PATH names, Program Files / user-profile fixed roots).
    // The debugger's sibling rule auto-trusts a gdb ONLY next to one of these; the
    // sibling of a confirmed planted candidate or of a Settings override rides the
    // debugger consent like every other unprobed executable.
    trusted_detect: HashSet<String>,
    overrides: HashMap<String, String>,         // lang_key -> Settings-registered path
    confirmed_fixed: HashSet<String>,           // pass #101: planted-root/extension candidates the user confirmed
    refused_fixed: HashSet<String>,             // pass #123 (wave-4 N6b): sticky refusal — the path is never re-asked and never re-run; Settings' explicit override is the way to change one's mind
    // pass #158 (wave-c C6): the per-path consent-dialog cooldown — bounds the
    // prompt-fatigue loop (the page could otherwise open one modal per call).
    // In-memory only: a restart forgets the cooldown, never the consent.
    last_dialog: std::collections::HashMap<String, std::time::Instant>,
    // pass #163 (wave-12 W12-14): a GLOBAL last-dialog timestamp. The per-path map alone
    // let the page open one modal per DISTINCT path forever (and grow the map without
    // bound); this plus a capped map bounds the dialog rate regardless of path variety.
    last_dialog_any: Option<std::time::Instant>,
}

impl AllowedBinaries {
    // pass #163 (wave-12 W12-14): the consent-dialog cooldown, now BOUNDED. Returns true
    // when an override dialog may fire NOW (recording the timestamp), false when cooled
    // down. Two limits: a GLOBAL minimum interval between any two override dialogs, and a
    // per-path interval; the per-path map is capped (oldest evicted) so page-named distinct
    // paths cannot grow it forever. The caller must NOT hold the allowed lock across the
    // blocking dialog — this records the stamp and releases, then the dialog runs.
    fn dialog_cooldown_ok(&mut self, bin: &str) -> bool {
        const GLOBAL_INTERVAL: std::time::Duration = std::time::Duration::from_secs(2);
        const PER_PATH_INTERVAL: std::time::Duration = std::time::Duration::from_secs(5);
        const MAX_TRACKED: usize = 128;
        let now = std::time::Instant::now();
        if self.last_dialog_any.is_some_and(|t| t.elapsed() < GLOBAL_INTERVAL) {
            return false;
        }
        if self.last_dialog.get(bin).is_some_and(|t| t.elapsed() < PER_PATH_INTERVAL) {
            return false;
        }
        if self.last_dialog.len() >= MAX_TRACKED && !self.last_dialog.contains_key(bin) {
            if let Some(oldest) = self.last_dialog.iter().min_by_key(|(_, t)| **t).map(|(k, _)| k.clone()) {
                self.last_dialog.remove(&oldest);
            }
        }
        self.last_dialog.insert(bin.to_string(), now);
        self.last_dialog_any = Some(now);
        true
    }
}


#[derive(Default, Clone)]
pub struct CphState(Arc<Inner>);

static JOB_SEQ: AtomicU64 = AtomicU64::new(1);

pub(crate) struct JobGuard {
    inner: Arc<Inner>,
    job: Arc<ActiveJob>,
}

impl JobGuard {
    pub(crate) fn begin(inner: &Arc<Inner>) -> Result<JobGuard, String> { Self::begin_owned(inner,None,false) }
    fn begin_debug(inner:&Arc<Inner>, request:Option<String>)->Result<JobGuard,String> { Self::begin_owned(inner,request,true) }
    fn begin_owned(inner:&Arc<Inner>, request:Option<String>, is_debug:bool)->Result<JobGuard,String> {
        if let Some(id)=request.as_deref() { validate_debug_id(id)?; }
        let mut slot=lock(&inner.active);
        if slot.is_some() { return Err("a local run is already in progress".into()); }
        let mut cancelled=lock(&inner.cancelled_debug);
        cancelled.retain(|_,at| at.elapsed()<Duration::from_secs(120));
        if request.as_ref().is_some_and(|id| cancelled.contains_key(id)) { return Err("debug start was cancelled".into()); }
        let job=Arc::new(ActiveJob { id:JOB_SEQ.fetch_add(1,Ordering::Relaxed), cancel:Arc::new(AtomicBool::new(false)), pid:AtomicU32::new(0), debug_request:request, is_debug });
        *slot=Some(job.clone());
        Ok(JobGuard {inner:inner.clone(),job})
    }
    pub(crate) fn cancellation(&self)->Arc<AtomicBool> { self.job.cancel.clone() }
    pub(crate) fn matches_request(&self, request:Option<&str>)->bool { request.is_none() || self.job.debug_request.as_deref()==request }
    pub(crate) fn matches_step_request(&self, request:Option<&str>)->bool {
        // Older callers without a stable startup ID must restart through the current client.
        request.is_some() && self.job.debug_request.as_deref()==request && !self.job.cancel.load(Ordering::SeqCst)
    }
}
fn validate_debug_id(id:&str)->Result<(),String> {
    if id.is_empty() || id.len()>80 || !id.bytes().all(|b| b.is_ascii_alphanumeric() || b==b'-' || b==b'_') {
        return Err("invalid debug request ID".into());
    }
    Ok(())
}

impl Drop for JobGuard {
    fn drop(&mut self) {
        let mut slot = lock(&self.inner.active);
        if slot.as_ref().map(|j| j.id) == Some(self.job.id) {
            *slot = None;
        }
    }
}

impl CphState {
    /// Where the persisted override registry lives (app data dir). Set once in setup().
    pub fn set_persist_dir(&self, dir: PathBuf) {
        *lock(&self.0.persist_dir) = Some(dir);
    }

    /// Boot-time load of the persisted override registry (pass #96). Entries already
    /// registered in this session win — the load only fills gaps. Pass #101: the file
    /// may be the OLD flat {lang: path} map or the NEW {overrides, confirmed_fixed}
    /// document — both load, the new format wins on save.
    pub fn load_persisted_overrides(&self) {
        let Some(dir) = lock(&self.0.persist_dir).clone() else { return; };
        let path = dir.join("cph-overrides.json");
        // pass #163 (wave-12 W12-17): cap the registry file BEFORE reading it. The entry
        // caps below bound the parsed allowlist, but read_to_string would still allocate a
        // corrupted or hand-planted multi-GB file whole. 1 MiB is far above any legitimate
        // registry (≤128 short paths). Same stat-then-read posture as the secure store.
        const MAX_REGISTRY_BYTES: u64 = 1024 * 1024;
        match fs::metadata(&path) {
            Ok(m) if m.len() > MAX_REGISTRY_BYTES => {
                eprintln!("cph: the override registry file exceeds the size bound — ignoring it");
                return;
            }
            Ok(_) => {}
            Err(_) => return, // missing/unreadable — nothing to load (first boot)
        }
        let Ok(text) = fs::read_to_string(&path) else { return; };
        // pass #158 (wave-c C4c + wave-11 W11-L04): the registry file is load-VALIDATED —
        // entries are capped (a corrupted or hand-planted megabyte list cannot bloat the
        // allowlist) and shapes are enforced (strings only, the seven real language keys
        // for overrides).
        const MAX_ENTRIES: usize = 128;
        const MAX_PATH_LEN: usize = 260;
        let Ok(v) = serde_json::from_str::<serde_json::Value>(&text) else { return; };
        let mut allowed = lock(&self.0.allowed);
        let fill = |map: &serde_json::Map<String, serde_json::Value>, allowed: &mut AllowedBinaries| {
            for (lang, path) in map {
                if let Some(p) = path.as_str() {
                    if p.len() > MAX_PATH_LEN || !LANG_KEYS.contains(&lang.as_str()) { continue; }
                    allowed.overrides.entry(lang.clone()).or_insert_with(|| p.to_string());
                }
            }
        };
        match v.as_object() {
            Some(o) if o.contains_key("overrides") || o.contains_key("confirmed_fixed") || o.contains_key("refused_fixed") => {
                if let Some(m) = o.get("overrides").and_then(|m| m.as_object()) {
                    fill(m, &mut allowed);
                }
                if let Some(list) = o.get("confirmed_fixed").and_then(|l| l.as_array()) {
                    for p in list.iter().take(MAX_ENTRIES) {
                        if let Some(s) = p.as_str().filter(|s| !s.is_empty() && s.len() <= MAX_PATH_LEN) {
                            allowed.confirmed_fixed.insert(s.to_string());
                        }
                    }
                }
                if let Some(list) = o.get("refused_fixed").and_then(|l| l.as_array()) {
                    for p in list.iter().take(MAX_ENTRIES) {
                        if let Some(s) = p.as_str().filter(|s| !s.is_empty() && s.len() <= MAX_PATH_LEN) {
                            allowed.refused_fixed.insert(s.to_string());
                        }
                    }
                }
            }
            Some(o) => fill(o, &mut allowed), // old flat format
            None => {}                        // unrecognizable — ignore, do not poison the session
        }
    }

    /// Write the registry after every confirmed change (tmp + rename — a crash mid-write
    /// must never leave a half file that silently loses the user's confirmations).
    fn save_persisted_overrides(&self) {
        // pass #158 (wave-c C4c + wave-11 W11-L04): the save is SERIALIZED (concurrent
        // saves shared one .tmp path — a competing rename could lose the latest
        // acceptance/refusal) and failures are LOGGED, not swallowed.
        static SAVE_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
        let _guard = SAVE_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let Some(dir) = lock(&self.0.persist_dir).clone() else { return; };
        let (map, fixed, refused) = { let a = lock(&self.0.allowed); (a.overrides.clone(), a.confirmed_fixed.clone(), a.refused_fixed.clone()) };
        if fs::create_dir_all(&dir).is_err() {
            eprintln!("cph: the override registry dir could not be created — the registry stays in memory");
            return;
        }
        let doc = serde_json::json!({ "overrides": map, "confirmed_fixed": fixed, "refused_fixed": refused });
        // pass #163 (wave-12 W12-17): a serialization failure is LOGGED, not swallowed —
        // the same honesty the write-failure path below already keeps.
        let json = match serde_json::to_string_pretty(&doc) {
            Ok(j) => j,
            Err(e) => {
                eprintln!("cph: the override registry could not be serialized ({e}) — consents may not survive a restart");
                return;
            }
        };
        let tmp = dir.join("cph-overrides.json.tmp");
        if fs::write(&tmp, json).is_ok() && fs::rename(&tmp, dir.join("cph-overrides.json")).is_ok() {
            return;
        }
        eprintln!("cph: the override registry write FAILED — consents may not survive a restart");
    }

    /// An outstanding Run/Compile stop must not cancel a newer debugger session.
    /// Debugger Stop uses its request ID. App shutdown separately handles both lanes.
    pub fn stop(&self) -> bool {
        match lock(&self.0.active).as_ref().filter(|job| !job.is_debug) {
            Some(j) => { j.cancel.store(true, Ordering::SeqCst); true }
            None => false,
        }
    }

    fn stop_debug(&self, request:Option<&str>)->Result<bool,String> {
        if let Some(id)=request { validate_debug_id(id)?; }
        let active=lock(&self.0.active);
        if let Some(id)=request {
            let mut cancelled=lock(&self.0.cancelled_debug);
            cancelled.retain(|_,at| at.elapsed()<Duration::from_secs(120));
            if cancelled.len()>=64 && !cancelled.contains_key(id) {
                if let Some(old)=cancelled.iter().min_by_key(|(_,at)| **at).map(|(id,_)|id.clone()) { cancelled.remove(&old); }
            }
            cancelled.insert(id.to_string(),Instant::now());
        }
        if let Some(job)=active.as_ref().filter(|j| j.is_debug && (request.is_none() || j.debug_request.as_deref()==request)) {
            job.cancel.store(true,Ordering::SeqCst);
            return Ok(true);
        }
        Ok(request.is_some())
    }

    /// App exit: kill whatever is running right now and drop the cached build dir.
    pub fn cleanup(&self) {
        if let Some(j) = lock(&self.0.active).as_ref() {
            j.cancel.store(true, Ordering::SeqCst);
            let pid = j.pid.load(Ordering::SeqCst);
            if pid != 0 { kill_tree(pid); }
        }
        if let Some(b) = lock(&self.0.cache).take() {
            let _ = fs::remove_dir_all(&b.tmp);
        }
    }
}

fn set_cache(inner: &Inner, build: Build) {
    let old = lock(&inner.cache).replace(build);
    if let Some(o) = old { let _ = fs::remove_dir_all(&o.tmp); }
}

// The build cache key must include the C++ standard (pass #52): switching the language
// select between CPP17 and CPP20 with unchanged source must NOT reuse the old binary.
fn key_of(lang_key: &str, binary: &str, source: &str, std: Option<&str>) -> u64 {
    let mut h = DefaultHasher::new();
    lang_key.hash(&mut h);
    binary.hash(&mut h);
    source.hash(&mut h);
    std.hash(&mut h);
    h.finish()
}

// argv-only commands mean a hostile std cannot inject anything, but a stray flag value
// would still produce a confusing compiler error — accept only real -std shapes.
fn sanitize_std(std: &Option<String>) -> Option<String> {
    match std.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(s) if s.len() <= 16 && s.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '+') => Some(s.to_string()),
        _ => None,
    }
}

fn new_tmp_dir(job_id: u64) -> Result<PathBuf, String> {
    make_tmp_dir(job_id, false)
}

fn make_tmp_dir(job_id: u64, _case_files: bool) -> Result<PathBuf, String> {
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let tmp: PathBuf = std::env::temp_dir().join(format!("delcc-cph-{stamp}-{job_id}"));
    // pass #158 (wave-c C7): unix shared /tmp gets an EXCLUSIVE, owner-only create —
    // the old create_dir_all followed a symlink race and left a world-readable dir.
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        std::fs::DirBuilder::new()
            .mode(0o700)
            .create(&tmp)
            .map_err(|e| format!("tmp dir: {e}"))?;
    }
    // pass #186: the WINDOWS branch creates the session dir WITH its LOW mandatory
    // label at creation time (the documented no-privilege path) — the post-creation
    // SetNamedSecurityInfoW route needs SeSecurityPrivilege and fails (1008) for a
    // normal process. FAIL-CLOSED: an existing dir is refused, never reused.
    #[cfg(not(unix))]
    if _case_files {
        crate::restrict::create_case_dir_low(&tmp)
    } else {
        crate::restrict::create_dir_low(&tmp)
    }.map_err(|e| format!("tmp dir: {e}"))?;
    Ok(tmp)
}

// ---------- detect ----------

#[derive(Serialize, Clone)]
pub struct Toolchain {
    lang_key: String, // matches lib/langmap.ts buckets: cpp/python/java/rust/go/pascal/javascript
    label: String,
    binary: String, // the exact candidate name that answered — fed back into cph_run
    version: String,
}

// pass #142 (wave-8 W8-07): the shared version-probe runner. Command::output() waits for
// EOF and buffers EVERYTHING — an approved-but-malfunctioning executable could hang
// detection forever (the spawn_blocking worker never returns; forced rescans piled up
// blocked workers) or flood host memory with version output. Every probe now runs under
// a hard deadline and a byte cap: both pipes are drained by threads into capped buffers,
// the child is killed at the deadline, and only a SUCCESS exit is admitted.
pub(crate) const PROBE_TIMEOUT: Duration = Duration::from_secs(5);
pub(crate) const PROBE_CAP: usize = 64 * 1024;

fn drain_capped<R: std::io::Read + Send + 'static>(pipe: R, cap: usize, tag: u8, tx: mpsc::Sender<(u8, Vec<u8>)>) {
    std::thread::spawn(move || {
        let mut reader = pipe;
        let mut buf: Vec<u8> = Vec::new();
        let mut chunk = [0u8; 4096];
        loop {
            match reader.read(&mut chunk) {
                Ok(0) => break,
                Ok(n) => {
                    let room = cap.saturating_sub(buf.len());
                    let take = n.min(room);
                    buf.extend_from_slice(&chunk[..take]);
                    if buf.len() >= cap {
                        break; // cap reached — stop draining; the deadline path reaps the child
                    }
                }
                Err(_) => break,
            }
        }
        let _ = tx.send((tag, buf));
    });
}

// Runs `bin args` with stdin closed, returns (exit_success, stdout-first combined
// output up to ~2*cap). None = the child could not be spawned. A child that outlives
// the deadline makes the probe FAIL — deadline is not compatible with success, and an
// early-successful parent does not mask it (wave-11 W11-06's finite reproduction).
// pass #157 (wave-11 W11-06): the probe tree is CONTAINED — on Windows the child is
// created suspended, tracked by a kill-on-close Job, and resumed (descendants inherit
// the Job, so the wave-11 reproduction's escaped grandchild dies with the handle
// instead of outliving the probe); on unix the child leads its own process group so
// the tree kill reaches everything. The direct-child kill stays as the belt.
pub(crate) fn probe_with_limit(bin: &str, args: &[&str], timeout: Duration, cap: usize) -> Option<(bool, String)> {
    let mut c = new_cmd(bin);
    c.args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        c.process_group(0);
    }
    #[cfg(windows)]
    let (mut child, _probe_job) = match spawn_tracked_suspended(&mut c, None) {
        Ok(pair) => pair,
        Err(_) => return None,
    };
    #[cfg(not(windows))]
    let mut child = crate::process::spawn(&mut c).ok()?;
    let out_pipe = child.stdout.take()?;
    let err_pipe = child.stderr.take()?;
    // pass #157 (wave-11 W11-L01): the streams are TAGGED and combined
    // stdout-first — reader-completion order used to flip the merge, and the
    // first-line version gate read nondeterminism.
    let (tx, rx) = mpsc::channel::<(u8, Vec<u8>)>();
    drain_capped(out_pipe, cap, 0, tx.clone());
    drain_capped(err_pipe, cap, 1, tx);
    let deadline = Instant::now() + timeout;
    let mut out_buf: Vec<u8> = Vec::new();
    let mut err_buf: Vec<u8> = Vec::new();
    let mut readers_done = 0;
    let mut timed_out = false;
    while readers_done < 2 {
        let now = Instant::now();
        if now >= deadline {
            timed_out = true;
            break;
        }
        match rx.recv_timeout(deadline - now) {
            Ok((tag, buf)) => {
                if tag == 0 { out_buf.extend_from_slice(&buf); } else { err_buf.extend_from_slice(&buf); }
                readers_done += 1;
            }
            Err(_) => break, // timeout or disconnect — the cleanup path owns it now
        }
    }
    // Incomplete drain = the deadline hit (or a reader died) BEFORE both streams
    // finished: kill the tree (the Job's kill-on-close takes the descendants with it),
    // belt-kill the direct child, give the readers a short bounded window to flush,
    // and mark the probe FAILED — a deadline never reports success.
    let mut status = None;
    if readers_done < 2 {
        timed_out = true;
        kill_tree(child.id());
        let _ = child.kill();
        let flush = Instant::now() + Duration::from_millis(250);
        while readers_done < 2 && Instant::now() < flush {
            match rx.recv_timeout(Duration::from_millis(50)) {
                Ok((tag, buf)) => {
                    if tag == 0 { out_buf.extend_from_slice(&buf); } else { err_buf.extend_from_slice(&buf); }
                    readers_done += 1;
                }
                Err(_) => break,
            }
        }
    }
    // The child must be gone by the deadline too: a drain that stopped at the cap leaves
    // it blocked on a full pipe, so it is killed, not waited on forever.
    while !timed_out && status.is_none() && Instant::now() < deadline {
        match child.try_wait() {
            Ok(Some(s)) => {
                status = Some(s);
                break;
            }
            Ok(None) => std::thread::sleep(Duration::from_millis(20)),
            Err(_) => break,
        }
    }
    // pass #163 (wave-12 W12-18): the wait loop above fell out with no status — the child
    // did not exit on its own inside the deadline (it overran the clock, or try_wait
    // errored). That is a FAILED probe even if the kill+reap below captures a just-after-
    // the-bell exit(0): the #157 W11-06 rule requires finishing INSIDE the deadline. Mark
    // it timed_out so the post-deadline reap cannot launder an overrun into success.
    if status.is_none() {
        timed_out = true;
    }
    if status.is_none() {
        // pass #145 (wave-9 W9-03): kill the TREE, not the direct child — a probe
        // target that spawned its own children (`cmd /c ping` in the regression test)
        // used to orphan them past the deadline; taskkill /T reaches the descendants
        // the same way the engine paths already do.
        kill_tree(child.id());
        // pass #143 (self-sweep F2): the post-kill reap cannot block the detect worker
        // either — try_wait under its own deadline. A child that survives even the kill
        // (the never-seen corner: kill() of our own child failing) is abandoned as
        // failed instead of being waited on forever.
        let reap_deadline = Instant::now() + Duration::from_secs(5);
        while status.is_none() {
            match child.try_wait() {
                Ok(Some(s)) => status = Some(s),
                Ok(None) => {
                    if Instant::now() >= reap_deadline {
                        break;
                    }
                    std::thread::sleep(Duration::from_millis(20));
                }
                Err(_) => break,
            }
        }
    }
    // pass #157 (W11-06): a deadline or incomplete drain is a FAILED probe even when
    // the parent exited successfully during cleanup — success requires the child to
    // finish on its own inside the deadline with both streams read to completion.
    let ok = !timed_out && readers_done == 2 && status.map(|s| s.success()).unwrap_or(false);
    let mut collected = out_buf;
    if !err_buf.is_empty() {
        if !collected.is_empty() { collected.push(b'\n'); }
        collected.extend_from_slice(&err_buf);
    }
    Some((ok, String::from_utf8_lossy(&collected).into_owned()))
}

// pass #157 (wave-11 W11-05): an explicit PATH walk for bare compiler/interpreter
// names. The OS's own bare-name lookup starts at the CURRENT EXECUTABLE DIRECTORY
// (Rust 1.99 Command docs) — a portable delcc.exe with a planted compiler-named
// neighbor would execute the plant when the detector probed a bare name. Returns the
// first existing file; on Windows the .exe suffix is tried. An unresolvable name
// returns None and the candidate is SKIPPED (fail-closed: no PATH hit, no claim).
fn resolve_in_path(name: &str) -> Option<std::path::PathBuf> {
    let path = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&path) {
        let direct = dir.join(name);
        if direct.is_file() {
            return Some(direct);
        }
        #[cfg(windows)]
        {
            let exe = direct.with_extension("exe");
            if exe.is_file() {
                return Some(exe);
            }
        }
    }
    None
}

// pass #163 (wave-12 W12-04): pin a bare toolchain name to its PATH-resolved absolute
// path BEFORE it is executed. The detector already pins (probe_one, #157/W11-05), but
// the run/compile path admitted bare names by candidate_lang and handed them straight
// to new_cmd — whose Windows lookup starts at the EXECUTABLE DIRECTORY, so a planted
// python.exe/g++.exe neighbor beside delcc.exe would run instead of the PATH toolchain
// the detector claimed. Absolute paths (the normal cph_detect feed, detected/override
// entries) pass through unchanged; an unresolvable bare name fails closed, exactly like
// the detector skipping it. This is the execution-side twin of probe_one's pinning.
fn pinned_binary(binary: &str) -> Result<String, String> {
    if Path::new(binary).is_absolute() {
        return Ok(binary.to_string());
    }
    resolve_in_path(binary)
        .map(|p| p.to_string_lossy().into_owned())
        .ok_or_else(|| format!("CPH: toolchain '{binary}' was not found in PATH"))
}

fn probe_one(candidates: &[&str], version_args: &[&str]) -> Option<(String, String)> {
    probe_one_with(candidates, &resolve_in_path, &|path|probe_with_limit(path,version_args,PROBE_TIMEOUT,PROBE_CAP))
}
fn probe_one_with(candidates:&[&str], resolve:&dyn Fn(&str)->Option<PathBuf>, probe:&dyn Fn(&str)->Option<(bool,String)>)->Option<(String,String)> {
    for bin in candidates {
        // pass #157 (W11-05): every bare candidate is probed by its RESOLVED ABSOLUTE
        // path and that path is what the allowlist stores — executable identity is
        // pinned, not a string. Absolute inputs (the fixed roots) pass through.
        let pinned = if std::path::Path::new(bin).is_absolute() {
            bin.to_string()
        } else {
            let Some(path) = resolve(bin) else { continue; };
            path.to_string_lossy().into_owned()
        };
        let Some((ok, combined)) = probe(pinned.as_str()) else {
            continue;
        };
        // several of these (java -version, fpc -iV on some builds) write to stderr, not stdout.
        let first_line = combined.lines().next().unwrap_or("").trim().to_string();
        // Nyx pass #8 gate, re-ported over the Claude pass #11 payload: a probe must SUCCEED and
        // print its own version. The Microsoft Store app-execution-alias stubs (python3/python)
        // run fine, print "Python was not found..." and exit 9009 — the first real detect
        // claimed the stub as a Python toolchain. status gate + marketing-line guard.
        const NOT_FOUND: &str = "was not found";
        if ok && !first_line.is_empty() && !first_line.contains(NOT_FOUND) {
            return Some((pinned, first_line));
        }
    }
    None
}

fn push(out: &mut Vec<Toolchain>, lang_key: &str, label: &str, found: Option<(String, String)>) {
    if let Some((binary, version)) = found {
        out.push(Toolchain { lang_key: lang_key.into(), label: label.into(), binary, version });
    }
}

fn have(out: &[Toolchain], lang_key: &str) -> bool {
    out.iter().any(|t| t.lang_key == lang_key)
}

// pass #100 (He: "more probing locations — standard default installation paths of
// common compilers/interpreters, if non-PATH'd"): after the PATH probes fail for a
// language, try the well-known fixed install locations. is_file() gates every
// pass #123 (wave-4 N6b, audit- + adjudication-confirmed): a PLANTED candidate is a
// PATH, not a toolchain. The version probe EXECUTES the file, and execution now
// happens only AFTER the native confirmation in cph_detect accepts the path
// (existence-checked only here — `is_file` runs no code). Refusals persist too, so
// a path is asked exactly once, ever. The comment this replaces claimed planted
// candidates were "never executed-or-admitted silently" while push_fixed ran
// `<candidate> --version` before anyone was asked — the exact gap N6b names; this
// restructure makes the claim true.
struct PlantedCandidate {
    lang_key: String,
    label: String,
    path: std::path::PathBuf,
    version_args: &'static [&'static str],
}

fn have_planted(planted: &[PlantedCandidate], lang_key: &str) -> bool {
    planted.iter().any(|c| c.lang_key == lang_key)
}

fn push_fixed(out: &mut Vec<Toolchain>, planted: &mut Vec<PlantedCandidate>, plant: bool, lang_key: &str, label: &str, candidates: Vec<std::path::PathBuf>, version_args: &'static [&'static str]) {
    if have(out, lang_key) || have_planted(planted, lang_key) {
        return;
    }
    for c in candidates {
        // pass #158 (wave-c C5): existence checks in ATTACKER-PLANTABLE roots follow
        // symlinks — a planted symlink to a UNC path makes Windows contact the remote
        // server (an NTLM leak) during mere detection. Reparse points are refused;
        // only real local files qualify.
        if let Ok(md) = std::fs::symlink_metadata(&c) {
            if md.file_type().is_symlink() || !md.is_file() {
                continue;
            }
        } else {
            continue;
        }
        if plant {
            // existence check only — the probe (an execution) is gated by consent in cph_detect
            planted.push(PlantedCandidate { lang_key: lang_key.into(), label: label.into(), path: c, version_args });
            return;
        }
        if let Some((binary, version)) = probe_one(&[c.to_string_lossy().as_ref()], version_args) {
            out.push(Toolchain { lang_key: lang_key.into(), label: label.into(), binary, version });
            return;
        }
    }
}

// Version-numbered install dirs (Python312, jdk-21.0.3, 3.2.2 …): newest first so the
// probe prefers the latest toolchain when several are installed.
fn glob_dirs(dir: &std::path::Path, prefix: &str) -> Vec<std::path::PathBuf> {
    let mut v: Vec<std::path::PathBuf> = match std::fs::read_dir(dir) {
        Ok(rd) => rd
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            // pass #158 (wave-c C5): symlink-aware — reparse points are skipped
            .filter(|p| {
                std::fs::symlink_metadata(p).map(|m| m.is_dir() && !m.file_type().is_symlink()).unwrap_or(false)
                    && p.file_name().is_some_and(|n| n.to_string_lossy().starts_with(prefix))
            })
            .collect(),
        Err(_) => Vec::new(),
    };
    v.sort();
    v.reverse();
    v
}

// pass #163 (wave-12 W12-13): the C5 rule (symlink_metadata, refuse reparse points)
// extended to the remaining DETECTOR DISCOVERY walks. A planted symlink to a UNC path
// makes Windows contact the remote server (an NTLM leak) during mere detection, so a
// discovered candidate must be a REAL LOCAL file/dir — never a reparse point. These name
// the check the C5 fix inlined in push_fixed/glob_dirs. Scope: discovery in plantable
// roots only. PATH resolution (resolve_in_path), the user-named override existence check,
// and the trusted compiler-sibling/PATH debugger discovery deliberately still follow
// symlinks — those are user-trusted locations where symlinked toolchains are legitimate
// (disclosed in SECURITY.md and the lane FIXES note).
fn is_real_file(p: &std::path::Path) -> bool {
    std::fs::symlink_metadata(p).map(|m| m.is_file() && !m.file_type().is_symlink()).unwrap_or(false)
}
fn is_real_dir(p: &std::path::Path) -> bool {
    std::fs::symlink_metadata(p).map(|m| m.is_dir() && !m.file_type().is_symlink()).unwrap_or(false)
}

// pass #100 (He: "same for probing compiler/interpreter off VSCode"): some VS Code
// extensions bundle a MinGW/Python toolchain. The scan is BOUNDED so it can never
// become a filesystem crawl: direct extension dirs only (60 max), walk depth 3,
// hard entry cap, node_modules/.git pruned, at most two hits per language.
fn walk_find(dir: &std::path::Path, name: &str, depth: u8, checked: &mut usize, cap: usize) -> Vec<std::path::PathBuf> {
    let mut found = Vec::new();
    if depth == 0 || *checked >= cap {
        return found;
    }
    if let Ok(rd) = std::fs::read_dir(dir) {
        for e in rd.filter_map(|e| e.ok()) {
            *checked += 1;
            if *checked >= cap {
                break;
            }
            let p = e.path();
            let fname = p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
            if fname == "node_modules" || fname == ".git" {
                continue;
            }
            if is_real_file(&p) && fname == name {
                found.push(p);
            } else if is_real_dir(&p) {
                found.extend(walk_find(&p, name, depth - 1, checked, cap));
            }
            if found.len() >= 2 {
                break;
            }
        }
    }
    found
}

fn vscode_extension_toolchains(profile: &std::path::Path) -> (Vec<std::path::PathBuf>, Vec<std::path::PathBuf>) {
    let mut gpp = Vec::new();
    let mut py = Vec::new();
    let ext = profile.join(".vscode").join("extensions");
    let mut checked = 0usize;
    if let Ok(rd) = std::fs::read_dir(&ext) {
        for e in rd.filter_map(|e| e.ok()).take(60) {
            let d = e.path();
            if !is_real_dir(&d) {
                continue;
            }
            if gpp.len() < 2 {
                gpp.extend(walk_find(&d, "g++.exe", 3, &mut checked, 400).into_iter().take(2));
            }
            if py.len() < 2 {
                py.extend(walk_find(&d, "python.exe", 3, &mut checked, 400).into_iter().take(2));
            }
            if gpp.len() >= 2 && py.len() >= 2 {
                break;
            }
        }
    }
    (gpp, py)
}

// Returns (trusted, planted): trusted = PATH + admin-writable Program Files roots +
// the running user's own profile dirs (LOCALAPPDATA/USERPROFILE — a same-account
// attacker can already execute code, so there is nothing to gate); planted = C:\-root
// dirs (a standard user can create those on default Windows) and VS Code extension
// bundles — each gated by the native confirmation in cph_detect before any use.
fn detect_all() -> (Vec<Toolchain>, Vec<PlantedCandidate>) {
    let mut out = Vec::new();
    let mut planted: Vec<PlantedCandidate> = Vec::new();
    // PATH probes first — a toolchain the user put on PATH always wins.
    push(&mut out, "cpp", "C++", probe_one(&["g++", "clang++"], &["--version"]));
    push(&mut out, "python", "Python", probe_one(&["python3", "python"], &["--version"]));
    push(&mut out, "rust", "Rust", probe_one(&["rustc"], &["--version"]));
    push(&mut out, "go", "Go", probe_one(&["go"], &["version"]));
    push(&mut out, "pascal", "Pascal", probe_one(&["fpc"], &["-iV"]));
    push(&mut out, "javascript", "Node.js", probe_one(&["node"], &["--version"]));
    // java needs both compiler and runtime; only claim it when the compiler answers.
    // pass #156 (wave-11 W11-04): the toolchain binary is JAVAC — the PATH branch
    // stored the runtime's probe, so the compile passed javac's arguments to `java`
    // and exited 1 (reproduced by the wave-11 auditor on an ordinary PATH JDK). The
    // run path derives the sibling runtime or falls back to PATH.
    push(&mut out, "java", "Java", probe_one(&["javac"], &["-version"]));
    let local = std::env::var_os("LOCALAPPDATA").map(std::path::PathBuf::from);
    let profile = std::env::var_os("USERPROFILE").map(std::path::PathBuf::from);
    let pf = |p: std::path::PathBuf| -> Vec<std::path::PathBuf> { vec![p] };
    // pass #99/#100: trusted fixed locations — admin-writable Program Files and the
    // per-user profile dirs (Code::Blocks per-user, Dev-C++ all-users, rustup, Node).
    push_fixed(&mut out, &mut planted, false, "cpp", "C++", {
        let mut v = Vec::new();
        if let Some(lad) = &local {
            v.push(lad.join(r"Programs\CodeBlocks\MinGW\bin\g++.exe"));
        }
        v.extend([
            std::path::PathBuf::from(r"C:\Program Files\CodeBlocks\MinGW\bin\g++.exe"),
            std::path::PathBuf::from(r"C:\Program Files (x86)\Dev-Cpp\MinGW64\bin\g++.exe"),
        ]);
        v
    }, &["--version"]);
    // python: per-user installer default (newest first) + Program Files — trusted
    if let Some(lad) = &local {
        for d in glob_dirs(&lad.join(r"Programs\Python"), "Python") {
            push_fixed(&mut out, &mut planted, false, "python", "Python", pf(d.join("python.exe")), &["--version"]);
            if have(&out, "python") {
                break;
            }
        }
    }
    if !have(&out, "python") {
        for d in glob_dirs(std::path::Path::new(r"C:\Program Files"), "Python") {
            push_fixed(&mut out, &mut planted, false, "python", "Python", pf(d.join("python.exe")), &["--version"]);
            if have(&out, "python") {
                break;
            }
        }
    }
    // rustup's default never touches PATH on machines where cargo was skipped
    if let Some(prof) = &profile {
        push_fixed(&mut out, &mut planted, false, "rust", "Rust", pf(prof.join(r".cargo\bin\rustc.exe")), &["--version"]);
    }
    push_fixed(&mut out, &mut planted, false, "go", "Go", vec![
        std::path::PathBuf::from(r"C:\Program Files\Go\bin\go.exe"),
    ], &["version"]);
    push_fixed(&mut out, &mut planted, false, "javascript", "Node.js", vec![
        std::path::PathBuf::from(r"C:\Program Files\nodejs\node.exe"),
    ], &["--version"]);
    // java: the JDK vendors' default roots (newest first); both javac and java must
    // answer from the SAME directory, matching the PATH rule above.
    if !have(&out, "java") {
        'java: for root in [std::path::PathBuf::from(r"C:\Program Files\Java"), std::path::PathBuf::from(r"C:\Program Files\Eclipse Adoptium"), std::path::PathBuf::from(r"C:\Program Files (x86)\Java")] {
            for d in glob_dirs(&root, "jdk") {
                let bin = d.join("bin");
                let javac = bin.join("javac.exe");
                let java = bin.join("java.exe");
                if is_real_file(&javac) && is_real_file(&java) {
                    if let (Some((_c1, jc)), Some((_c2, _jr))) = (
                        probe_one(&[javac.to_string_lossy().as_ref()], &["-version"]),
                        probe_one(&[java.to_string_lossy().as_ref()], &["-version"]),
                    ) {
                        out.push(Toolchain {
                            lang_key: "java".into(),
                            label: "Java".into(),
                            binary: javac.to_string_lossy().to_string(),
                            version: jc,
                        });
                        break 'java;
                    }
                }
            }
        }
    }
    // pass #101 (wave-3 N6): PLANTED-root candidates — standard users can create C:\
    // dirs on default Windows, so a cross-user plant lands here and must be confirmed
    // before delcc ever executes it. Same toolchains as #100, relocated by trust.
    push_fixed(&mut out, &mut planted, true, "cpp", "C++", vec![
        std::path::PathBuf::from(r"C:\MinGW\bin\g++.exe"),
        std::path::PathBuf::from(r"C:\mingw64\bin\g++.exe"),
        std::path::PathBuf::from(r"C:\TDM-GCC-64\bin\g++.exe"),
        std::path::PathBuf::from(r"C:\msys64\mingw64\bin\g++.exe"),
        std::path::PathBuf::from(r"C:\msys64\ucrt64\bin\g++.exe"),
        std::path::PathBuf::from(r"C:\Dev-Cpp\MinGW64\bin\g++.exe"),
    ], &["--version"]);
    if !have(&out, "python") && !have_planted(&planted, "python") {
        for d in glob_dirs(std::path::Path::new(r"C:\"), "Python3") {
            push_fixed(&mut out, &mut planted, true, "python", "Python", pf(d.join("python.exe")), &["--version"]);
            if have(&out, "python") || have_planted(&planted, "python") {
                break;
            }
        }
    }
    push_fixed(&mut out, &mut planted, true, "go", "Go", vec![
        std::path::PathBuf::from(r"C:\Go\bin\go.exe"),
    ], &["version"]);
    // FPC ships versioned (C:\FPC\3.2.2\bin\...); Lazarus bundles its own at C:\lazarus
    if !have(&out, "pascal") && !have_planted(&planted, "pascal") {
        'fpc: for root in [std::path::PathBuf::from(r"C:\FPC"), std::path::PathBuf::from(r"C:\lazarus\fpc")] {
            for d in glob_dirs(&root, "") {
                for arch in ["i386-win32", "x86_64-win64"] {
                    let exe = d.join("bin").join(arch).join("fpc.exe");
                    if is_real_file(&exe) {
                        push_fixed(&mut out, &mut planted, true, "pascal", "Pascal", pf(exe), &["-iV"]);
                        if have(&out, "pascal") || have_planted(&planted, "pascal") {
                            break 'fpc;
                        }
                    }
                }
            }
        }
    }
    // VS Code extension-bundled toolchains (bounded scan) — planted: an extension dir
    // is same-account writable, and conservatively we confirm before executing
    if let Some(prof) = &profile {
        let (gpp, py) = vscode_extension_toolchains(prof);
        for p in gpp {
            push_fixed(&mut out, &mut planted, true, "cpp", "C++", pf(p), &["--version"]);
            if have(&out, "cpp") || have_planted(&planted, "cpp") {
                break;
            }
        }
        for p in py {
            push_fixed(&mut out, &mut planted, true, "python", "Python", pf(p), &["--version"]);
            if have(&out, "python") || have_planted(&planted, "python") {
                break;
            }
        }
    }
    (out, planted)
}

// Async + spawn_blocking: a plain `fn` command runs on the main thread in Tauri 2 and the
// probes (java -version in particular) would freeze the window while they run.
#[tauri::command]
pub async fn cph_detect(state: tauri::State<'_, CphState>, force: Option<bool>) -> Result<Vec<Toolchain>, String> {
    // pass #129 (attack-surface A5/P5): the full probe set spawns 10–30 short-lived
    // processes per call, and the command is reachable by any page JS — the pinned CSP
    // was the only wall between a compromised page and a spawn loop running for the
    // app's lifetime. A 60 s TTL cache turns "unbounded spawn loop" into "one spawn set
    // per minute"; the cached answer is the POST-consent result (confirmed planted
    // entries included), and the Settings button passes force=true for a real re-scan —
    // the change-of-mind path that also refreshes the cache.
    const DETECT_TTL: std::time::Duration = std::time::Duration::from_secs(60);
    let force = force.unwrap_or(false);
    if !force {
        let cached = lock(&state.0.detect_cache);
        if let Some((at, tcs)) = cached.as_ref() {
            if at.elapsed() < DETECT_TTL {
                return Ok(tcs.clone());
            }
        }
    }
    // pass #141 (wave-8 W8-L01): force=true used to skip the TTL entirely — page JS
    // could issue concurrent forced calls and each would run the full 10–30-process
    // probe set, bypassing exactly the spawn-loop mitigation the cache provides. ALL
    // detection now serializes on one async gate: a caller arriving mid-scan waits for
    // the winner, then reads the cache it just wrote; and a forced rescan is honored at
    // most once per 3 s (the Settings change-of-mind button keeps working — a loop of
    // forced calls degrades to the cached answer instead of a spawn storm).
    const FORCE_MIN_INTERVAL: std::time::Duration = std::time::Duration::from_secs(3);
    let _gate = state.0.detect_gate.lock().await;
    {
        let cached = lock(&state.0.detect_cache);
        if let Some((at, tcs)) = cached.as_ref() {
            // pass #157 (wave-11 W11-L02): the forced window REPLACES the 60 s TTL —
            // the old `elapsed < DETECT_TTL || (force && elapsed < 3s)` let the 60 s
            // clause dominate, so a forced rescan returned stale data for a full minute.
            let ttl = if force { FORCE_MIN_INTERVAL } else { DETECT_TTL };
            if at.elapsed() < ttl {
                return Ok(tcs.clone());
            }
        }
    }
    let (mut found, planted) = tauri::async_runtime::spawn_blocking(detect_all).await.unwrap_or_default();
    // pass #101/#123 (wave-4 N6b): planted candidates (C:\-root dirs, VS Code extension
    // bundles) NEVER execute until the native confirmation accepts the path — the
    // version probe IS an execution, so consent now comes strictly FIRST (the old
    // order probed and then asked, running a planted file before anyone was asked;
    // the dialog also no longer shows a version string obtained by running the very
    // thing it asks about). An acceptance persists and probes here; a refusal
    // persists too (pass #123), so the path is never re-asked and never re-run —
    // Settings' explicit override is the way to change one's mind.
    for cand in planted {
        let path_str = cand.path.to_string_lossy().to_string();
        let (confirmed, refused) = {
            let allowed = lock(&state.0.allowed);
            (allowed.confirmed_fixed.contains(&path_str), allowed.refused_fixed.contains(&path_str))
        };
        if refused {
            continue; // sticky refusal — do not ask again, do not run
        }
        // pass #158 (wave-c C6): the blocking dialog leaves the async runtime
        if !confirmed && !tauri::async_runtime::spawn_blocking({
            let lang_key = cand.lang_key.clone();
            let path_str = path_str.clone();
            move || confirm_override(&lang_key, &path_str)
        }).await.unwrap_or(false) {
            let mut allowed = lock(&state.0.allowed);
            if allowed.refused_fixed.insert(path_str) {
                drop(allowed);
                state.save_persisted_overrides();
            }
            continue;
        }
        if !confirmed {
            let mut allowed = lock(&state.0.allowed);
            if allowed.confirmed_fixed.insert(path_str.clone()) {
                drop(allowed);
                state.save_persisted_overrides();
            }
        }
        // consent (or a prior acceptance) is on record — only NOW does the candidate run
        if let Some((binary, version)) = probe_one(&[path_str.as_str()], cand.version_args) {
            found.push(Toolchain { lang_key: cand.lang_key, label: cand.label, binary, version });
        }
    }
    {
        let mut allowed = lock(&state.0.allowed);
        allowed.detected = found.iter().fold(HashMap::new(), |mut m, t| {
            m.entry(t.lang_key.clone()).or_default().insert(t.binary.clone());
            m
        });
        // pass #142 (W8-06): the trust class split — everything detected WITHOUT consent
        // is a trusted installation; confirmed planted candidates (their paths sit in
        // confirmed_fixed) and Settings overrides (the overrides map) name a path the
        // user chose for the COMPILER, and their sibling gdb never was.
        allowed.trusted_detect = found
            .iter()
            .filter(|t| {
                !allowed.confirmed_fixed.contains(&t.binary)
                    && !allowed.overrides.values().any(|v| v == &t.binary)
            })
            .map(|t| t.binary.clone())
            .collect();
    }
    *lock(&state.0.detect_cache) = Some((std::time::Instant::now(), found.clone()));
    Ok(found)
}

// ---------- pass #78: execution allowlist (Sonnet S1 leg 2) ----------

fn validate_binary_shape(bin: &str) -> Result<(), String> {
    if bin.trim().is_empty() {
        return Err("CPH: no toolchain binary given".into());
    }
    if bin.len() > 260 {
        return Err("CPH: toolchain path too long".into());
    }
    if bin.chars().any(|c| c.is_control()) {
        return Err("CPH: toolchain path has control characters".into());
    }
    Ok(())
}

// The detector's candidate table as a lang -> name floor. Admitting a bare name here
// never admits anything the detector wouldn't have probed itself; EXECUTION then pins
// it to the PATH-resolved absolute path (pinned_binary, pass #163/W12-04), so the run
// uses the same toolchain identity cph_detect claimed — not an exe-dir neighbor.
fn candidate_lang(name: &str) -> Option<&'static str> {
    Some(match name {
        "g++" | "clang++" => "cpp",
        "python3" | "python" => "python",
        "rustc" => "rust",
        "go" => "go",
        "fpc" => "pascal",
        "node" => "javascript",
        "javac" | "java" => "java",
        _ => return None,
    })
}

fn validate_binary(inner: &Inner, lang_key: &str, binary: &str) -> Result<(), String> {
    validate_binary_shape(binary)?;
    if candidate_lang(binary) == Some(lang_key) {
        return Ok(());
    }
    let allowed = lock(&inner.allowed);
    if allowed.detected.get(lang_key).map(|set| set.contains(binary)).unwrap_or(false) {
        return Ok(());
    }
    if allowed.overrides.get(lang_key).map(|v| v == binary).unwrap_or(false) {
        return Ok(());
    }
    Err(format!(
        "CPH: binary '{binary}' is not an allowed {lang_key} toolchain (detected candidates or Settings overrides only)"
    ))
}

// The version flag each language's own detector probe answers with — kept for reference
// in comments only; see confirm_override below for why probing is NOT the override gate.

// Settings' per-language toolchain override (lib/cph.ts) mirrors its choice here so
// cph_run/cph_compile can admit it. pass #96 (re-audit N1): shape + existence alone
// admitted ANY existing file — the webview could register cmd.exe silently and only the
// pinned CSP stood in the way. A version-probe gate was tried first and DROPPED: console
// binaries like cmd.exe exit 0 printing interactive banners ("Microsoft Windows
// [Version 10.0.…]"), so classifying binaries by their --version output is whack-a-mole.
// The robust boundary is the one the re-audit recommended: the confirmation happens
// OUTSIDE the page — a native dialog the user must accept. Registration persists across
// sessions, so the dialog fires only when an override actually changes (first set, or a
// value the persisted registry does not already hold). Blank clears the registration.
// pass #101 (wave-3 N1b, audit-confirmed): the dialog was MB_OKCANCEL but the result
// was compared to IDYES — an OK/Cancel box returns IDOK/IDCANCEL, never IDYES, so the
// confirmation could NEVER succeed and no toolchain override was ever registrable.
// MB_YESNO matches the question being asked; the return-code mapping is a pure fn so
// tests reach it on every platform (the dialog itself stays cfg'd out of tests).
#[cfg(any(windows, test))]
fn confirm_rc_is_yes(rc: i32) -> bool {
    rc == 6 // windows_sys IDYES; 1=IDOK, 2=IDCANCEL, 7=IDNO all refuse
}

// pass #102 (wave-3 P2): the button set is stated ONCE, as raw values usable on every
// platform, so the pairing test can pin the rc mapping to the actual dialog — N1b's
// root cause was precisely a flag/mapping mismatch (OK/Cancel buttons paired with an
// IDYES check). Values: MB_YESNO=0x4, MB_ICONQUESTION=0x20, MB_SETFOREGROUND=0x10000,
// MB_TOPMOST=0x40000 (windows_sys constants).
// pass #158 (wave-c C2): MB_DEFBUTTON2 (0x100) joins the flags — the consent dialog
// defaults to NO, so a keystroke racing a planted-candidate dialog (He typing while
// cph_detect raises it) REFUSES instead of accepting. Enter/Space now refuse.
#[cfg(any(windows, test))]
const OVERRIDE_DIALOG_FLAGS: u32 = 0x4 | 0x20 | 0x10000 | 0x40000 | 0x100;

#[cfg(all(windows, not(test)))]
fn confirm_override(lang_key: &str, bin: &str) -> bool {
    // pass #158 (wave-c C3): the FIXED warning leads; the page-influenced text follows.
    // pass #166 (wave-10 bidi): sanitize at the SINK, not only at the command boundary —
    // the planted-candidate caller passes a filesystem-discovered path that never crossed
    // cph_set_override, so it reached MessageBoxW with Cf (U+202E) intact.
    let bin = dialog_safe(bin);
    let lang_key = dialog_safe(lang_key);
    confirm_dialog(
        "delcc \u{2014} toolchain override",
        &format!(
            "Only confirm a path you chose yourself in delcc Settings. Refuse anything else.\r\n\r\nAllow \u{201c}{bin}\u{201d} to be used as the {lang_key} toolchain?"
        ),
    )
}
// pass #129 (attack-surface A3 symmetry): the debugger consent uses the same native-dialog
// machinery with its own wording. pass #142 (wave-8 W8-06): this gate now covers every
// debugger candidate that is NOT auto-trusted — PATH-derived ones AND the sibling gdb of
// a consent-gated or Settings-overridden compiler (the user's action named the compiler,
// never the debugger beside it) — so "came off PATH" alone would understate the gate.
#[cfg(all(windows, not(test)))]
fn confirm_debugger(bin: &str, cancel: &AtomicBool) -> DebuggerConsent {
    // pass #166 (wave-10 bidi): sink-side sanitization — find_gdb_candidates paths reach
    // this dialog without ever crossing dialog_safe, and Cf could reorder the prompt.
    let bin = dialog_safe(bin);
    let message = format!(
        "Allow \u{201c}{bin}\u{201d} to run as the step-by-step debugger?\r\n\r\ndelcc only auto-trusts the debugger shipped beside a toolchain it detected on its own. This candidate was not. Refuse it if you did not install it."
    );
    confirm_debugger_dialog(
        "delcc \u{2014} debugger consent",
        &message,
        cancel,
    )
}
// pass #129: the MessageBoxW body both consent dialogs share (the button set, flags, and
// rc mapping stay exactly the ones pinned by #101/#102).
#[cfg(all(windows, not(test)))]
fn confirm_dialog(title: &str, message: &str) -> bool {
    use windows_sys::Win32::UI::WindowsAndMessaging::MessageBoxW;
    let text: Vec<u16> = message.encode_utf16().chain(std::iter::once(0)).collect();
    let title: Vec<u16> = format!("{title}\u{0}").encode_utf16().collect();
    unsafe {
        confirm_rc_is_yes(MessageBoxW(
            std::ptr::null_mut(),
            text.as_ptr(),
            title.as_ptr(),
            OVERRIDE_DIALOG_FLAGS,
        ))
    }
}
// pass #144 (wave-8 W8-L18): DISCLOSED CONSENT BOUNDARY on non-Windows builds — there
// is no native dialog to host, so both consent gates answer true and the confirm-once
// records never engage. The shipped and documented target is Windows (DPAPI, Job
// Objects, the native MessageBoxW); a non-Windows build is a development lane whose
// consent boundaries are exactly the ones the page could have anyway. SECURITY.md
// states this plainly.
#[cfg(any(not(windows), test))]
fn confirm_override(_lang_key: &str, _bin: &str) -> bool {
    true // test builds and non-Windows builds have no dialog to show
}
#[cfg(any(not(windows), test))]
fn confirm_debugger(_bin: &str, cancel: &AtomicBool) -> DebuggerConsent {
    if cancel.load(Ordering::SeqCst) { DebuggerConsent::Cancelled }
    else { DebuggerConsent::Approved } // no dialog host exists on these builds
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[allow(dead_code)] // `Unavailable` is constructed only by the non-test Windows dialog host.
pub(crate) enum DebuggerConsent {
    Approved,
    Refused,
    Cancelled,
    Unavailable,
}

// A debugger prompt has its own short-lived UI thread. Stop can return its request
// owner immediately, close the matching dialog, and discard any late button result.
#[cfg(windows)]
fn confirm_debugger_dialog(title: &str, message: &str, cancel: &AtomicBool) -> DebuggerConsent {
    static DIALOG_SEQ: AtomicU64 = AtomicU64::new(1);
    let dialog_title = format!("{title} [{}:{}]", std::process::id(), DIALOG_SEQ.fetch_add(1, Ordering::Relaxed));
    run_debugger_dialog(&dialog_title, message, cancel)
}

#[cfg(windows)]
fn run_debugger_dialog(title: &str, message: &str, cancel: &AtomicBool) -> DebuggerConsent {
    use std::sync::mpsc::{self, TryRecvError};
    use std::time::{Duration, Instant};
    use windows_sys::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_DEFBUTTON2, MB_ICONQUESTION, MB_SETFOREGROUND, MB_TOPMOST, MB_YESNO};

    if cancel.load(Ordering::SeqCst) { return DebuggerConsent::Cancelled; }
    let title_w: Vec<u16> = title.encode_utf16().chain(std::iter::once(0)).collect();
    let message_w: Vec<u16> = message.encode_utf16().chain(std::iter::once(0)).collect();
    let (tx, rx) = mpsc::channel();
    let thread_title = title_w.clone();
    let thread_message = message_w.clone();
    let spawned = std::thread::Builder::new().name("delcc-debug-consent".into()).spawn(move || {
        let rc = unsafe {
            MessageBoxW(
                std::ptr::null_mut(), thread_message.as_ptr(), thread_title.as_ptr(),
                MB_YESNO | MB_ICONQUESTION | MB_SETFOREGROUND | MB_TOPMOST | MB_DEFBUTTON2,
            )
        };
        let _ = tx.send(rc);
    });
    let Ok(_dialog_thread) = spawned else { return DebuggerConsent::Unavailable; };

    loop {
        if cancel.load(Ordering::SeqCst) {
            let close_deadline = Instant::now() + Duration::from_secs(1);
            while Instant::now() < close_deadline {
                post_close_owned_message_box(&title_w);
                match rx.try_recv() {
                    Ok(_) | Err(TryRecvError::Disconnected) => break,
                    Err(TryRecvError::Empty) => std::thread::sleep(Duration::from_millis(20)),
                }
            }
            // If a window manager failed to close the prompt, its detached thread
            // has no state access and its eventual result cannot authorize a probe.
            return DebuggerConsent::Cancelled;
        }
        match rx.try_recv() {
            Ok(rc) => {
                if cancel.load(Ordering::SeqCst) { return DebuggerConsent::Cancelled; }
                return if confirm_rc_is_yes(rc) { DebuggerConsent::Approved } else { DebuggerConsent::Refused };
            }
            Err(TryRecvError::Disconnected) => return DebuggerConsent::Unavailable,
            Err(TryRecvError::Empty) => std::thread::sleep(Duration::from_millis(20)),
        }
    }
}

#[cfg(windows)]
fn post_close_owned_message_box(title: &[u16]) {
    use std::ffi::c_void;
    #[link(name = "user32")]
    extern "system" {
        fn FindWindowW(class_name: *const u16, window_name: *const u16) -> *mut c_void;
        fn PostMessageW(hwnd: *mut c_void, msg: u32, wparam: usize, lparam: isize) -> i32;
    }
    // MB_YESNO has no Cancel button and may ignore WM_CLOSE. Dispatch its
    // explicit No action; the cancelled owner discards even that result.
    const WM_COMMAND: u32 = 0x0111;
    const IDNO: usize = 7;
    unsafe {
        let hwnd = FindWindowW(std::ptr::null(), title.as_ptr());
        if !hwnd.is_null() { let _ = PostMessageW(hwnd, WM_COMMAND, IDNO, 0); }
    }
}

// pass #129 (attack-surface A3 symmetry): the planted-class confirm-once pattern (#123's
// A2 fix) applied to the debug lane's gdb selection. A PATH-derived gdb is not the
// compiler's own toolchain — the version gate alone admits any gdb.exe that prints a
// plausible number (audit A3.2), and probing it IS an execution. Consent comes strictly
// BEFORE the probe; refusals are sticky and persisted (never re-asked, never re-run);
// acceptances are persisted too, so the dialog fires once per path, ever. Sibling-of-
// compiler candidates never reach here (they inherit the allowlist's trust in the
// compiler — see debug.rs find_gdb_candidates).
pub(crate) fn consent_debugger(state: &CphState, bin: &str, cancel: &AtomicBool) -> DebuggerConsent {
    consent_debugger_with(state, bin, cancel, confirm_debugger)
}

fn consent_debugger_with(state: &CphState, bin: &str, cancel: &AtomicBool, confirm: impl FnOnce(&str, &AtomicBool) -> DebuggerConsent) -> DebuggerConsent {
    if cancel.load(Ordering::SeqCst) { return DebuggerConsent::Cancelled; }
    let (confirmed, refused) = {
        let allowed = lock(&state.0.allowed);
        (allowed.confirmed_fixed.contains(bin), allowed.refused_fixed.contains(bin))
    };
    if refused {
        return DebuggerConsent::Refused; // sticky refusal — do not ask again, do not run
    }
    if confirmed {
        return DebuggerConsent::Approved;
    }
    commit_debugger_consent(state, bin, cancel, confirm(bin, cancel))
}

fn commit_debugger_consent(state: &CphState, bin: &str, cancel: &AtomicBool, decision: DebuggerConsent) -> DebuggerConsent {
    if !matches!(decision, DebuggerConsent::Approved | DebuggerConsent::Refused) { return decision; }
    let mut allowed = lock(&state.0.allowed);
    // This is the decision commit: Stop during registry lock contention must
    // not turn a cancelled prompt into sticky policy for the next request.
    if cancel.load(Ordering::SeqCst) { return DebuggerConsent::Cancelled; }
    let changed = if decision == DebuggerConsent::Approved {
        allowed.confirmed_fixed.insert(bin.to_string())
    } else {
        allowed.refused_fixed.insert(bin.to_string())
    };
    drop(allowed);
    if changed { state.save_persisted_overrides(); }
    decision
}

// pass #158 (wave-c C3): the dialog text is BOUNDARY SURFACE — the page controls
// lang_key and binary, and confirm_override formats them straight into a MessageBoxW
// body. A long string or embedded CR/LF could rewrite the prompt or push the warning
// out of view. The language key is whitelisted to the seven real lanes; the binary is
// control-stripped and capped; the fixed warning leads the body.
pub const LANG_KEYS: [&str; 7] = ["cpp", "python", "java", "rust", "go", "pascal", "javascript"];
// pass #166 (wave-10 bidi): char::is_control() covers Unicode Cc ONLY, not Cf. A path
// carrying U+202E (RIGHT-TO-LEFT OVERRIDE) reorders the native MessageBoxW consent text,
// so a malicious path can be DISPLAYED as a trusted one. Dependency-free Cf enumeration.
fn is_format_char(c: char) -> bool {
    matches!(c as u32,
        0x00AD
        | 0x0600..=0x0605 | 0x061C | 0x06DD | 0x070F | 0x08E2
        | 0x180E
        | 0x200B..=0x200F
        | 0x202A..=0x202E
        | 0x2060..=0x2064 | 0x2066..=0x206F
        | 0xFEFF
        | 0xFFF9..=0xFFFB
        | 0x110BD | 0x110CD
        | 0x13430..=0x1343F
        | 0x1BCA0..=0x1BCA3
        | 0x1D173..=0x1D17A
        | 0xE0001 | 0xE0020..=0xE007F
    )
}
fn dialog_safe(s: &str) -> String {
    // pass #166 (wave-10 bidi): strip Cf alongside Cc — the cap counts KEPT chars.
    let cleaned: String = s.chars().filter(|c| !c.is_control() && !is_format_char(*c)).take(260).collect();
    cleaned
}
#[tauri::command]
pub async fn cph_set_override(state: tauri::State<'_, CphState>, lang_key: String, binary: String) -> Result<(), String> {
    if !LANG_KEYS.contains(&lang_key.as_str()) {
        return Err(format!("CPH: unknown language '{}`", dialog_safe(&lang_key)));
    }
    let bin = {
        let trimmed = binary.trim().to_string();
        dialog_safe(&trimmed)
    };
    if bin.is_empty() {
        let changed = { lock(&state.0.allowed).overrides.remove(&lang_key).is_some() };
        if changed { state.save_persisted_overrides(); }
        return Ok(());
    }
    validate_binary_shape(&bin)?;
    if (bin.contains('\\') || bin.contains('/')) && !Path::new(&bin).is_file() {
        return Err(format!("CPH: no file at '{bin}'"));
    }
    // already registered verbatim → silent no-op (the mirror fires on every boot/run)
    {
        let allowed = lock(&state.0.allowed);
        if allowed.overrides.get(&lang_key).map(|v| v == &bin).unwrap_or(false) {
            return Ok(());
        }
    }
    // pass #158 (wave-c C6): the blocking MessageBoxW leaves the async runtime, and a
    // per-path cooldown bounds the prompt-fatigue loop (the page could otherwise open
    // one modal per call). The cooldown gates only the DIALOG, not the registration.
    let dialog_inner = state.0.clone();
    let bin_for_dialog = bin.clone();
    let lang_for_dialog = lang_key.clone();
    let confirmed = tauri::async_runtime::spawn_blocking(move || {
        // pass #163 (wave-12 W12-14): the bounded cooldown (a global interval + a capped
        // per-path map) replaces the unbounded per-path-only check. The allowed lock is
        // released here, BEFORE the blocking dialog — never held across a modal.
        if !lock(&dialog_inner.allowed).dialog_cooldown_ok(&bin_for_dialog) {
            return false;
        }
        confirm_override(&lang_for_dialog, &bin_for_dialog)
    }).await.map_err(|e| format!("join: {e}"))?;
    if !confirmed {
        return Err(format!(
            "CPH: the {lang_key} toolchain override was not confirmed — nothing registered"
        ));
    }
    lock(&state.0.allowed).overrides.insert(lang_key, bin);
    state.save_persisted_overrides();
    Ok(())
}

// ---------- wire types ----------

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CphCase {
    id: String,
    input: String,
    expected: Option<String>,
    #[serde(default)]
    time_limit_ms: Option<u64>,   // lane 2: per-case override, falls back to the request's time_limit_ms
    #[serde(default)]
    memory_limit_mb: Option<u64>, // lane 1: per-case override; only enforced with the `job-mem-cap` feature
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct CphFileIo {
    input: Option<String>,
    output: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CphRunRequest {
    lang_key: String,
    binary: String, // from the matching cph_detect() Toolchain.binary — no re-probing here
    source: String,
    cases: Vec<CphCase>,
    file_io: Option<CphFileIo>,
    time_limit_ms: u64,
    #[serde(default)]
    memory_limit_mb: Option<u64>, // panel-wide default (lane asked for 256 as the fallback)
    #[serde(default)]
    std: Option<String>, // pass #52: selected C++ standard (c++03..c++20); None = compiler default
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CphCompileRequest {
    lang_key: String,
    binary: String,
    source: String,
    #[serde(default)]
    std: Option<String>,
}

// Output structs are snake_case on purpose: lib/transport.ts, lib/cph.ts, tmath/solve.ts and
// main.ts all read compile_ok / compile_log / time_ms / lang_key. (They were camelCase before
// pass #11, which made every field the TS side reads come back undefined.)
#[derive(Serialize)]
pub struct CphCaseResult {
    id: String,
    verdict: String, // AC | WA | RE | TLE | MLE | RAN (no expected output given) | CANCELLED
    stdout: String,
    stderr: String,
    time_ms: u128,
    exit_code: Option<i32>,
}

#[derive(Serialize)]
pub struct CphRunResponse {
    compile_ok: bool,
    compile_log: String,
    results: Vec<CphCaseResult>,
    cancelled: bool,
    // pass #159/#163 (wave-12 W12-02): true when every case ran under the
    // restricted-token launcher with its session temp corner LOW-labeled. The run is
    // FAIL-CLOSED — a self-restriction failure refuses the run; there is NO plain-spawn
    // fallback. The compile step is never wrapped (trusted toolchains). Carried for
    // diagnostics on the solve pane. No executed cases means false.
    #[serde(default)]
    sandboxed: bool,
}

#[derive(Serialize)]
pub struct CphCompileResponse {
    compile_ok: bool,
    compile_log: String,
    exit_code: Option<i32>,
    time_ms: u128,
    cancelled: bool,
}

// ---------- process capture ----------

struct Captured {
    stdout: Vec<u8>,
    stderr: Vec<u8>,
    status: Option<ExitStatus>,
    elapsed_ms: u128,
    timed_out: bool,
    cancelled: bool,
    output_limited: bool,
    capture_err: Option<String>,
    peak_bytes: Option<u64>, // Some(_) only when built with `job-mem-cap` and attach succeeded
    spawn_err: Option<String>,
    sandboxed: bool,
}


fn clip(bytes: &[u8]) -> String {
    let mut s = crate::process::decode_output(&bytes[..bytes.len().min(LOG_CAP)], bytes.len() > LOG_CAP);
    if bytes.len() > LOG_CAP { s.push_str("\n…(truncated)"); }
    s
}

// A regular file provides finite stdin without a blocking writer thread. A child
// that exits while a descendant keeps stdin open can no longer wedge a join.
struct TempDir(PathBuf);
impl Drop for TempDir {
    fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); }
}

fn spool_input(input: &str, job_id: u64) -> std::io::Result<(TempDir, fs::File)> {
    let dir = new_tmp_dir(job_id).map_err(std::io::Error::other)?;
    let spool = TempDir(dir);
    let mut file = fs::OpenOptions::new().read(true).write(true).create_new(true).open(spool.0.join("stdin"))?;
    file.write_all(input.as_bytes())?;
    file.seek(SeekFrom::Start(0))?;
    Ok((spool, file))
}

#[cfg(windows)]
trait CapturePipe: Read + std::os::windows::io::AsRawHandle + Send {}
#[cfg(windows)]
impl<T: Read + std::os::windows::io::AsRawHandle + Send> CapturePipe for T {}
#[cfg(unix)]
trait CapturePipe: Read + std::os::fd::AsRawFd + Send {}
#[cfg(unix)]
impl<T: Read + std::os::fd::AsRawFd + Send> CapturePipe for T {}

// Only read bytes known to be available. The reader owns this pipe exclusively,
// so another consumer cannot drain it between the readiness check and Read.
#[cfg(windows)]
fn pipe_ready(pipe: &impl CapturePipe) -> std::io::Result<Option<usize>> {
    use std::ffi::c_void;
    #[link(name = "kernel32")]
    extern "system" {
        fn PeekNamedPipe(handle: *mut c_void, buffer: *mut c_void, size: u32,
            read: *mut u32, available: *mut u32, remaining: *mut u32) -> i32;
    }
    let mut available = 0;
    let ok = unsafe { PeekNamedPipe(pipe.as_raw_handle(), std::ptr::null_mut(), 0,
        std::ptr::null_mut(), &mut available, std::ptr::null_mut()) };
    if ok != 0 { return Ok(Some(available as usize)); }
    let error = std::io::Error::last_os_error();
    if matches!(error.raw_os_error(), Some(109) | Some(233)) { Ok(None) } else { Err(error) }
}

#[cfg(unix)]
fn pipe_ready(pipe: &impl CapturePipe) -> std::io::Result<Option<usize>> {
    #[repr(C)]
    struct PollFd { fd: i32, events: i16, revents: i16 }
    extern "C" { fn poll(fds: *mut PollFd, count: usize, timeout: i32) -> i32; }
    let mut fd = PollFd { fd: pipe.as_raw_fd(), events: 1, revents: 0 }; // POLLIN
    let ready = unsafe { poll(&mut fd, 1, 0) };
    if ready < 0 { return Err(std::io::Error::last_os_error()); }
    // POLLHUP/POLLERR also require a final read, which returns remaining data/EOF.
    if ready == 0 { Ok(Some(0)) } else { Ok(Some(4096)) }
}

struct PipeOutput { bytes: Vec<u8>, error: Option<String> }

fn read_pipe(mut pipe: impl CapturePipe, stop: Arc<AtomicBool>, limited: Arc<AtomicBool>, failed: Arc<AtomicBool>) -> PipeOutput {
    let mut output = PipeOutput { bytes: Vec::new(), error: None };
    let mut chunk = [0u8; 4096];
    while !stop.load(Ordering::SeqCst) {
        let available = match pipe_ready(&pipe) {
            Ok(None) => break,
            Ok(Some(0)) => { std::thread::sleep(PIPE_POLL); continue; }
            Ok(Some(n)) => n,
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(e) => { output.error = Some(e.to_string()); break; }
        };
        // The extra byte distinguishes exactly-at-limit output from overflow.
        let take = available.min(chunk.len()).min(OUTPUT_CAP - output.bytes.len() + 1);
        match pipe.read(&mut chunk[..take]) {
            Ok(0) => break,
            Ok(n) => {
                let retained = n.min(OUTPUT_CAP - output.bytes.len());
                output.bytes.extend_from_slice(&chunk[..retained]);
                if n > retained { limited.store(true, Ordering::SeqCst); break; }
            }
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(e) if e.kind() == std::io::ErrorKind::BrokenPipe => break,
            Err(e) => { output.error = Some(e.to_string()); break; }
        }
    }
    if output.error.is_some() { failed.store(true, Ordering::SeqCst); }
    output
}

// Runs one process with a wall-clock limit, watching the job's cancel flag. On Windows
// the RUN is wrapped in the restricted-token launcher (LOW integrity, fail-closed —
// pass #159/#163); the compile step (sandbox=false) and non-Windows builds run unwrapped
// at the user's own privilege level, like running it from a terminal. With the `job-mem-cap`
// feature on Windows, a committed-memory cap is attached too (see the `job` module);
// everywhere else, no memory limit. Threads drain stdout/stderr concurrently with the
// run so large output can't deadlock the pipe. Timeout and Stop both kill the whole tree.
// pass #159 (wave-c C1): the standard Windows argument quoting — the launcher passes
// the pre-quoted line verbatim to CreateProcessW, so every argument must carry
// the classic backslash/quote escapes. Arguments are delcc-built paths and fixed
// tokens; the quoting still follows the full algorithm.
//
// pass #163 (wave-12 W12-09): backslashes are BUFFERED, not emitted immediately.
// The old code pushed each '\' as it scanned AND counted it, so a following quote
// got n + (2n+1) = 3n+1 backslashes and a trailing run got 3n — both wrong. The
// MSVCRT rule is: n backslashes before a quote → 2n+1; before a normal char → n;
// before the closing quote → 2n. Buffer the count and flush it at the delimiter.
#[cfg(any(windows, test))]
fn quote_windows_arg(arg: &std::ffi::OsStr) -> String {
    let s = arg.to_string_lossy();
    let mut q = String::with_capacity(s.len() + 2);
    q.push('"');
    let mut backslashes = 0usize;
    for c in s.chars() {
        match c {
            '\\' => { backslashes += 1; }
            '"' => {
                q.push_str(&"\\".repeat(backslashes * 2 + 1));
                q.push('"');
                backslashes = 0;
            }
            _ => {
                q.push_str(&"\\".repeat(backslashes));
                backslashes = 0;
                q.push(c);
            }
        }
    }
    q.push_str(&"\\".repeat(backslashes * 2));
    q.push('"');
    q
}

fn capture(mut cmd: Command, input: Option<&str>, limit: Duration, _memory_limit_mb: Option<u64>, job: &ActiveJob, sandbox: bool, output: Option<&fs::File>) -> Captured {
    let mut result = Captured {
        stdout: Vec::new(), stderr: Vec::new(), status: None, elapsed_ms: 0,
        timed_out: false, cancelled: false, output_limited: false, capture_err: None,
        peak_bytes: None, spawn_err: None,
        sandboxed: false,
    };
    let mut input_spool = None;
    let mut stdin_file: Option<std::fs::File> = None;
    if let Some(input) = input.filter(|s| !s.is_empty()) {
        match spool_input(input, job.id) {
            Ok((spool, file)) => { input_spool = Some(spool); stdin_file = Some(file); }
            Err(e) => { result.spawn_err = Some(format!("stdin: {e}")); return result; }
        }
    }
    // pass #159 (wave-c C1): the stdio wiring moves ahead of the restricted wrap —
    // the launcher carries the SAME stdio (the spool stdin handle and the output
    // pipes pass through to the sandboxed child via inheritance).
    if let Some(f) = &stdin_file {
        match f.try_clone() {
            Ok(clone) => { cmd.stdin(Stdio::from(clone)); }
            Err(e) => { result.spawn_err = Some(format!("stdin: {e}")); return result; }
        }
    } else {
        cmd.stdin(Stdio::null());
    }
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());
    #[cfg(windows)]
    {
        // pass #163 (wave-12 W12-01): the restricted-token sandbox wraps the RUN of
        // untrusted contest code ONLY. `sandbox` is false for the compile step, which
        // runs trusted, allowlisted toolchains at the caller's medium integrity —
        // wrapping compile in the LOW launcher broke it: a LOW process cannot write
        // its intermediate temp files to the user's MEDIUM %TEMP% (MIC no-write-up).
        // This restores the #159 design ("the compile step ... not launcher-wrapped").
        if sandbox {
            // pass #159/#160 (wave-c C1): re-wrap the command in delcc's own launcher
            // (current_exe + the magic argv + the pre-quoted child line). The
            // intermediate lowers ITS OWN token (only existing traversal privilege kept,
            // Administrators deny-only, LOW integrity) and CreateProcessW's the child with the
            // inherited stdio; the session tmp dir carries a LOW mandatory label — the
            // child's writable corner. FAIL-CLOSED (W11-02 doctrine): a self-restriction
            // failure refuses the run (the launcher exits 3, reason on stderr) — there
            // is NO plain-spawn fallback. The debug lane is likewise unwrapped — hence
            // unsandboxed and page-reachable at full user rights (pass #166, wave-10 S1).
            // pass #182: EVERY run now carries the session cwd. FAIL CLOSED when
            // there is no corner or the LOW label cannot be installed — a run
            // without its promised containment does not happen (W11-02 doctrine).
            let dir = match cmd.get_current_dir() {
                Some(d) => d.to_path_buf(),
                None => { result.spawn_err = Some("sandbox: no session cwd".into()); return result; }
            };
            // pass #186: the label is guaranteed by the CREATION (create_dir_low in
            // new_tmp_dir); the post-creation label route is gone (1008 without
            // SeSecurityPrivilege). The corner's existence is the containment proof.
            if !dir.exists() {
                result.spawn_err = Some("sandbox: session directory is missing".into());
                return result;
            }
            let sandboxed = true;
            let exe = match std::env::current_exe() {
                Ok(e) => e,
                Err(e) => { result.spawn_err = Some(format!("current_exe: {e}")); return result; }
            };
            let mut line = String::new();
            line.push_str(&quote_windows_arg(cmd.get_program()));
            for a in cmd.get_args() {
                line.push(' ');
                line.push_str(&quote_windows_arg(a));
            }
            let mut launcher = crate::cph::new_cmd(exe.to_string_lossy().as_ref());
            launcher.current_dir(&dir); // pass #182: the launcher must carry the session cwd
            #[cfg(not(test))]
            launcher.arg("__cph-restricted-child").arg("--").arg(&line);
            // libtest owns main() in unit tests. Dispatch through an isolated
            // helper to exercise the same LOW launcher without building the app.
            #[cfg(test)]
            launcher.args(["--ignored", "--exact", "cph::tests::file_io_launcher", "--nocapture"])
                .env("DELCC_TEST_CHILD_LINE", &line);
            match &stdin_file {
                Some(f) => match f.try_clone() {
                    Ok(clone) => { launcher.stdin(Stdio::from(clone)); }
                    Err(e) => { result.spawn_err = Some(format!("stdin: {e}")); return result; }
                },
                None => { launcher.stdin(Stdio::null()); }
            }
            launcher.stdout(Stdio::piped()).stderr(Stdio::piped());
            cmd = launcher;
            result.sandboxed = sandboxed;
        }
    }
    #[cfg(unix)]
    {
        let _ = sandbox; // the restricted-token launcher is windows-only
        use std::os::unix::process::CommandExt;
        cmd.process_group(0); // own group -> kill_tree can reach every descendant
    }
    // Every compiler/run child is tracked before its first instruction, including
    // uncapped builds. Descendant ownership must not depend on memory-cap policy.
    #[cfg(windows)]
    let (mut child, mut _job) = match spawn_tracked_suspended(&mut cmd, _memory_limit_mb) {
            Ok(pair) => pair,
            Err(e) => {
                drop(cmd); // close the input handle before removing its temporary file
                result.spawn_err = Some(e);
                return result;
            }
    };
    #[cfg(not(windows))]
    let mut child: Child = match crate::process::spawn(&mut cmd) {
        Ok(c) => c,
        Err(e) => {
            drop(cmd); // close the input handle before removing its temporary file
            result.spawn_err = Some(e.to_string());
            return result;
        }
    };
    drop(cmd);
    let pid = child.id();
    job.pid.store(pid, Ordering::SeqCst);

    let stop_readers = Arc::new(AtomicBool::new(false));
    let limited = Arc::new(AtomicBool::new(false));
    let failed = Arc::new(AtomicBool::new(false));
    let stdout_pipe = child.stdout.take().expect("piped stdout");
    let stderr_pipe = child.stderr.take().expect("piped stderr");
    let (stop, cap, fail) = (stop_readers.clone(), limited.clone(), failed.clone());
    let out_reader = std::thread::spawn(move || read_pipe(stdout_pipe, stop, cap, fail));
    let (stop, cap, fail) = (stop_readers.clone(), limited.clone(), failed.clone());
    let err_reader = std::thread::spawn(move || read_pipe(stderr_pipe, stop, cap, fail));

    let start = Instant::now();
    loop {
        if result.status.is_none() {
            match child.try_wait() {
                Ok(status) => result.status = status,
                Err(e) => result.capture_err = Some(format!("wait: {e}")),
            }
        }
        result.cancelled = job.cancel.load(Ordering::SeqCst);
        result.output_limited = limited.load(Ordering::SeqCst)
            || output.is_some_and(|file| file.metadata().is_ok_and(|m| m.len() > OUTPUT_CAP as u64));
        // Completion includes both pipe readers. A reaped parent is not proof that
        // inherited handles closed, so deadline and Stop remain live during drain.
        if result.status.is_some() && out_reader.is_finished() && err_reader.is_finished()
            && !result.cancelled && !result.output_limited && !failed.load(Ordering::SeqCst) {
            break;
        }
        result.timed_out = !result.cancelled && !result.output_limited && start.elapsed() >= limit;
        if result.cancelled || result.timed_out || result.output_limited || failed.load(Ordering::SeqCst) || result.capture_err.is_some() {
            #[cfg(windows)]
            { result.peak_bytes = _job.as_ref().and_then(|j| j.peak_bytes()); drop(_job.take()); }
            #[cfg(not(windows))]
            kill_tree(pid); // reaches descendants even after the direct parent exited
            if result.status.is_none() {
                match child.terminate_and_wait() {
                    Ok(status) => result.status=Some(status),
                    Err(e) => { result.capture_err=Some(format!("termination: {e}")); kill_tree(pid); }
                }
            }
            break;
        }
        std::thread::sleep(PIPE_POLL);
    }

    // query peak memory BEFORE the job handle drops — dropping it (KILL_ON_JOB_CLOSE)
    // is also what guarantees any surviving descendant actually dies.
    #[cfg(windows)]
    { if result.peak_bytes.is_none() { result.peak_bytes = _job.as_ref().and_then(|j| j.peak_bytes()); } drop(_job); }
    // Readers check this flag before every bounded nonblocking read. No blocked
    // worker is detached, even if a descendant escaped process-tree termination.
    stop_readers.store(true, Ordering::SeqCst);
    let stdout = out_reader.join();
    let stderr = err_reader.join();
    for (name, stream) in [("stdout", stdout), ("stderr", stderr)] {
        match stream {
            Ok(stream) => {
                if let Some(e) = stream.error { result.capture_err = Some(format!("{name}: {e}")); }
                if name == "stdout" { result.stdout = stream.bytes; } else { result.stderr = stream.bytes; }
            }
            Err(_) => result.capture_err = Some(format!("{name} reader panicked")),
        }
    }
    result.output_limited |= limited.load(Ordering::SeqCst);
    result.elapsed_ms = start.elapsed().as_millis();
    job.pid.store(0, Ordering::SeqCst);
    drop(child);
    drop(input_spool);
    result
}

struct RunOutcome {
    stdout: Vec<u8>,
    stderr: String,
    time_ms: u128,
    timed_out: bool,
    cancelled: bool,
    output_limited: bool,
    capture_failed: bool,
    exit_code: Option<i32>,
    peak_bytes: Option<u64>,
    sandboxed: bool,
}

fn run_one(cmd: Command, input: &str, limit_ms: u64, memory_limit_mb: Option<u64>, job: &ActiveJob, output: Option<&fs::File>) -> RunOutcome {
    let c = capture(cmd, Some(input), Duration::from_millis(limit_ms), memory_limit_mb, job, true, output);
    if let Some(e) = c.spawn_err {
        return RunOutcome { stdout: Vec::new(), stderr: format!("spawn: {e}"), time_ms: 0, timed_out: false, cancelled: false, output_limited: false, capture_failed: true, exit_code: None, peak_bytes: None, sandboxed: false };
    }
    let mut stderr = clip(&c.stderr);
    if c.output_limited { stderr.push_str(&format!("\n{OUTPUT_LIMIT_MESSAGE}")); }
    if let Some(e) = &c.capture_err { stderr.push_str(&format!("\ncapture: {e}")); }
    RunOutcome {
        stdout: c.stdout,
        stderr,
        time_ms: c.elapsed_ms,
        timed_out: c.timed_out,
        cancelled: c.cancelled,
        output_limited: c.output_limited,
        capture_failed: c.capture_err.is_some(),
        sandboxed: c.sandboxed,
        exit_code: c.status.and_then(|s| s.code()),
        peak_bytes: c.peak_bytes,
    }
}

impl CphFileIo {
    fn validate(&self) -> Result<(), String> {
        if self.input.is_none() && self.output.is_none() {
            return Err("CPH: file I/O requires an input or output filename".into());
        }
        for name in self.input.iter().chain(&self.output) {
            // One portable component. Reject Win32 device aliases even with
            // extensions, alternate streams and trailing dot/space aliases.
            let stem = name.split('.').next().unwrap_or("").trim_end().to_ascii_uppercase();
            let numbered_device = stem.strip_prefix("COM").or_else(|| stem.strip_prefix("LPT"))
                .is_some_and(|n| matches!(n, "0"|"1"|"2"|"3"|"4"|"5"|"6"|"7"|"8"|"9"|"¹"|"²"|"³"));
            if name.is_empty() || name.len() > 128 || name.trim() != name || name.ends_with('.')
                || name.contains("..") || name.contains(['/', '\\', ':', '*', '?', '"', '<', '>', '|'])
                || name.chars().any(|c| c.is_control() || is_format_char(c))
                || matches!(stem.as_str(), "CON"|"PRN"|"AUX"|"NUL"|"CONIN$"|"CONOUT$") || numbered_device
            {
                return Err("CPH: invalid input or output filename; use a plain filename up to 128 bytes".into());
            }
        }
        if let (Some(input), Some(output)) = (&self.input, &self.output) {
            if input.to_lowercase() == output.to_lowercase() {
                return Err("CPH: input and output must have distinct filenames".into());
            }
        }
        Ok(())
    }
}

// The build directory is cached across runs. Fixtures never live there.
// Keep the original output handle: never reopen a child-controlled path.
struct CaseFiles {
    output: Option<fs::File>,
    #[cfg(unix)]
    output_path: Option<PathBuf>,
    dir: TempDir,
}

impl CaseFiles {
    fn create(io: &CphFileIo, input: &str, job_id: u64) -> Result<Self, String> {
        let dir = TempDir(make_tmp_dir(job_id, true)?);
        if let Some(name) = &io.input {
            fs::File::create_new(dir.0.join(name))
                .and_then(|mut f| f.write_all(input.as_bytes()))
                .map_err(|e| format!("CPH: create input file: {e}"))?;
        }
        let output = io.output.as_ref().map(|name| {
            let mut opts = fs::OpenOptions::new();
            #[cfg(windows)]
            {
                use std::os::windows::fs::OpenOptionsExt;
                use windows_sys::Win32::Storage::FileSystem::{FILE_SHARE_READ, FILE_SHARE_WRITE};
                opts.share_mode(FILE_SHARE_READ | FILE_SHARE_WRITE);
            }
            opts.read(true).write(true).create_new(true).open(dir.0.join(name))
        }).transpose().map_err(|e| format!("CPH: create output file: {e}"))?;
        Ok(Self {
            output,
            #[cfg(unix)]
            output_path: io.output.as_ref().map(|name| dir.0.join(name)),
            dir,
        })
    }

    fn collect(&mut self, out: &mut RunOutcome) {
        let Some(file) = self.output.as_mut() else { return };
        out.stdout.clear();
        // Windows denies delete sharing above. Unix allows unlinking an open
        // file: do not award AC for bytes in an abandoned inode, and never
        // open a replacement (including a symlink or pipe) for reading.
        #[cfg(unix)]
        {
            use std::os::unix::fs::MetadataExt;
            let current = self.output_path.as_ref().and_then(|p| fs::symlink_metadata(p).ok());
            if !matches!((current, file.metadata()), (Some(a), Ok(b))
                if a.is_file() && a.dev() == b.dev() && a.ino() == b.ino())
            {
                out.capture_failed = true;
                out.stderr.push_str("\nCPH: declared output file is missing or was replaced");
                return;
            }
        }
        match file.take(OUTPUT_CAP as u64 + 1).read_to_end(&mut out.stdout) {
            Ok(n) if n > OUTPUT_CAP => {
                out.stdout.truncate(OUTPUT_CAP);
                if !out.output_limited { out.stderr.push_str(&format!("\n{OUTPUT_LIMIT_MESSAGE}")); }
                out.output_limited = true;
            }
            Ok(_) => {}
            Err(e) => {
                out.capture_failed = true;
                out.stderr.push_str(&format!("\nCPH: read output file: {e}"));
            }
        }
    }
}

// ---------- build ----------

fn exe_path(tmp: &Path) -> PathBuf {
    tmp.join(if cfg!(windows) { "main.exe" } else { "main" })
}

fn source_name(lang_key: &str) -> Option<&'static str> {
    Some(match lang_key {
        "cpp" => "main.cpp",
        "rust" => "main.rs",
        "pascal" => "main.pas",
        "java" => "Main.java", // judge-shaped assumption, stated up front: `public class Main`. Surfaced in the UI tooltip too.
        "python" => "main.py",
        "javascript" => "main.js",
        "go" => "main.go",
        _ => return None,
    })
}

// What has to exist for a cached build dir to still be runnable.
fn artifact_path(lang_key: &str, tmp: &Path) -> PathBuf {
    match lang_key {
        "java" => tmp.join("Main.class"),
        "python" | "javascript" => tmp.join(source_name(lang_key).unwrap_or("main")),
        _ => exe_path(tmp),
    }
}

fn run_command(lang_key: &str, binary: &str, tmp: &Path, cwd: &Path) -> Result<Command, String> {
    let pinned = pinned_binary(binary)?; // pass #163 (W12-04): execute the PATH-pinned path, never an exe-dir neighbor
    let binary = pinned.as_str();
    match lang_key {
        "cpp" | "rust" | "pascal" | "go" => {
            // pass #182: the restricted launcher inherits this cwd; without it the
            // child inherited delcc's launch directory and CreateProcessW got
            // ERROR_ACCESS_DENIED from a LOW token.
            let mut c = new_cmd(exe_path(tmp).to_string_lossy().as_ref());
            c.current_dir(cwd);
            Ok(c)
        }
        "java" => {
            // pass #123 (attack-surface A4): the allowlist validates a specific javac
            // path — run ITS SIBLING java so the runtime is the same JDK the detector
            // answered with and Settings displays. Use PATH only if the pinned JDK
            // does not have its own runtime beside javac.
            let runtime = if cfg!(windows) { "java.exe" } else { "java" };
            let sibling = Path::new(binary).parent().map(|d| d.join(runtime)).filter(|p| p.is_file());
            let mut c = match sibling {
                Some(j) => new_cmd(j.to_string_lossy().as_ref()),
                None => new_cmd(&pinned_binary("java")?), // pass #163 (W12-04): PATH-pin the bare fallback too
            };
            c.current_dir(cwd).arg("-cp").arg(tmp).arg("Main");
            Ok(c)
        }
        "python" | "javascript" => {
            let mut c = new_cmd(binary);
            c.current_dir(cwd).arg(tmp.join(source_name(lang_key).unwrap_or("main")));
            Ok(c)
        }
        other => Err(format!("CPH: unsupported language '{other}'")),
    }
}

struct Prep {
    ok: bool,
    log: String,
    exit_code: Option<i32>,
    cancelled: bool,
}

fn compile_step(cmd: Command, who: &str, both_streams: bool, must_exist: Option<&Path>, job: &ActiveJob) -> Result<Prep, String> {
    let c = capture(cmd, None, COMPILE_LIMIT, None, job, false, None);
    if let Some(e) = c.spawn_err {
        return Err(format!("{who} spawn: {e}"));
    }
    let mut log = if both_streams {
        // fpc puts its errors on stdout, not stderr.
        format!("{}{}", clip(&c.stdout), clip(&c.stderr))
    } else {
        clip(&c.stderr)
    };
    if c.timed_out {
        log.push_str(&format!("\ncompile timed out after {} s", COMPILE_LIMIT.as_secs()));
    }
    if c.output_limited { log.push_str(&format!("\n{OUTPUT_LIMIT_MESSAGE}")); }
    if let Some(e) = &c.capture_err { log.push_str(&format!("\ncapture: {e}")); }
    let ok = !c.timed_out && !c.cancelled && !c.output_limited && c.capture_err.is_none() && c.status.map(|s| s.success()).unwrap_or(false) && must_exist.map(|p| p.exists()).unwrap_or(true);
    Ok(Prep { ok, log, exit_code: c.status.and_then(|s| s.code()), cancelled: c.cancelled })
}

fn ok_prep() -> Prep {
    Prep { ok: true, log: String::new(), exit_code: Some(0), cancelled: false }
}

// Writes the source and builds it. `check_scripts`: python/node have no build step; the explicit
// Compile button runs a syntax check for them (official client: "Kiểm tra cú pháp" on PY3),
// while Run skips it and lets the interpreter report any error per case, exactly as before.
// `debug`: pass #106 — the -g -O0 build for the step-by-step debugger (same allowlisted
// compiler, same tmp layout; only the optimization flags differ).
fn go_build_command(binary:&str, tmp:&Path, bin:&Path, source:&Path, debug:bool)->Command {
    let mut command=new_cmd(binary);
    command.current_dir(tmp).arg("build");
    if debug { command.arg("-gcflags=all=-N -l"); }
    command.arg("-o").arg(bin).arg(source);
    command
}

#[allow(clippy::too_many_arguments)] // existing explicit build inputs
fn prepare(lang_key: &str, binary: &str, source: &str, tmp: &Path, check_scripts: bool, job: &ActiveJob, std: Option<&str>, debug: bool) -> Result<Prep, String> {
    let pinned = pinned_binary(binary)?; // pass #163 (W12-04): execute the PATH-pinned path, never an exe-dir neighbor
    let binary = pinned.as_str();
    let name = source_name(lang_key).ok_or_else(|| format!("CPH: unsupported language '{lang_key}'"))?;
    let src = tmp.join(name);
    fs::write(&src, source).map_err(|e| format!("write source: {e}"))?;
    let bin = exe_path(tmp);
    match lang_key {
        "cpp" => {
            // pass #52: -std rides the selected judge language (c++03..c++20); None leaves the
            // toolchain's own default — the old hardcoded -std=c++17 restricted every compile.
            let mut c = new_cmd(binary);
            c.current_dir(tmp);
            if debug { c.arg("-g").arg("-O0"); } else { c.arg("-O2"); }
            if let Some(s) = std { c.arg(format!("-std={s}")); }
            c.arg("-o").arg(&bin).arg(&src);
            compile_step(c, binary, false, None, job)
        }
        "rust" => {
            let mut c = new_cmd(binary);
            c.current_dir(tmp); // pass #163 (W12-01): keep compiler artifacts in the session tmp, like cpp/go/java
            // pass #124: the step-by-step lane builds with `-g` (debuginfo) — gdb maps
            // the binary back to the draft's lines; there is no -O0 concept in rustc
            // and unoptimized codegen is what stepping wants.
            if debug { c.arg("-g"); } else { c.arg("-O"); }
            c.arg("-o").arg(&bin).arg(&src);
            compile_step(c, binary, false, None, job)
        }
        "pascal" => {
            let mut c = new_cmd(binary);
            c.current_dir(tmp); // pass #163 (W12-01): keep compiler artifacts in the session tmp, like cpp/go/java
            // pass #124: `-g` (DWARF) for the step-by-step lane — gdb steps fpc output.
            if debug { c.arg("-g"); } else { c.arg("-O2"); }
            c.arg("-o").arg(&bin).arg(&src);
            compile_step(c, binary, true, Some(&bin), job)
        }
        "java" => {
            // pass #123 (attack-surface A4): compile with the VALIDATED javac — the
            // #78 gate validated a specific binary; running bare PATH javac instead
            // meant the gate's promise wasn't the whole truth for java.
            let mut c = new_cmd(binary);
            c.current_dir(tmp).arg("-d").arg(tmp).arg(&src);
            compile_step(c, binary, false, None, job)
        }
        "go" => {
            // was `go run` per case (compile errors surfaced as per-case RE, and every case
            // recompiled). Building once gives a real compile step: CE state, faster cases.
            let c=go_build_command(binary,tmp,&bin,&src,debug);
            compile_step(c, binary, false, Some(&bin), job)
        }
        "python" if check_scripts => {
            let mut c = new_cmd(binary);
            c.current_dir(tmp).arg("-m").arg("py_compile").arg(&src);
            compile_step(c, binary, false, None, job)
        }
        "javascript" if check_scripts => {
            let mut c = new_cmd(binary);
            c.current_dir(tmp).arg("--check").arg(&src);
            compile_step(c, binary, false, None, job)
        }
        _ => Ok(ok_prep()),
    }
}

// ---------- commands ----------

// trailing-whitespace / line-ending insensitive compare — standard judge-style normalization.
fn normalize(s: &str) -> String {
    s.replace("\r\n", "\n")
        .lines()
        .map(|l| l.trim_end())
        .collect::<Vec<_>>()
        .join("\n")
        .trim_end()
        .to_string()
}

fn compile_blocking(inner: Arc<Inner>, req: CphCompileRequest) -> Result<CphCompileResponse, String> {
    if req.source.len() > MAX_SOURCE {
        return Err("CPH: source exceeds 1 MiB".into()); // pass #163 (W12-16)
    }
    validate_binary(&inner, &req.lang_key, &req.binary)?; // pass #78: before any slot or process is touched
    let guard = JobGuard::begin(&inner)?;
    let t0 = Instant::now();
    let std = sanitize_std(&req.std);
    let tmp = new_tmp_dir(guard.job.id)?;
    let prep = match prepare(&req.lang_key, &req.binary, &req.source, &tmp, true, &guard.job, std.as_deref(), false) {
        Ok(p) => p,
        Err(e) => { let _ = fs::remove_dir_all(&tmp); return Err(e); }
    };
    if prep.ok {
        // keep the build: a Run on unchanged source reuses it instead of invoking the compiler again
        let artifact = artifact_path(&req.lang_key, &tmp);
        set_cache(&inner, Build { key: key_of(&req.lang_key, &req.binary, &req.source, std.as_deref()), tmp, artifact, log: prep.log.clone() });
    } else {
        let _ = fs::remove_dir_all(&tmp);
    }
    Ok(CphCompileResponse {
        compile_ok: prep.ok,
        compile_log: prep.log,
        exit_code: prep.exit_code,
        time_ms: t0.elapsed().as_millis(),
        cancelled: prep.cancelled,
    })
}

// Windows jobs track peak usage even when their memory limit is disabled.
// A large peak alone cannot turn a normal runtime error into a limit failure.
fn failure_verdict(peak_bytes: Option<u64>, limit_mb: u64) -> &'static str {
    if cfg!(all(windows, feature = "job-mem-cap"))
        && peak_bytes.is_some_and(|peak| peak >= limit_mb.saturating_mul(1024 * 1024))
    {
        "MLE"
    } else {
        "RE"
    }
}

fn run_blocking(inner: Arc<Inner>, req: CphRunRequest) -> Result<CphRunResponse, String> {
    // pass #158 (wave-c C8): the request is bounded Rust-side — the frontend clamps
    // are UI politeness, not a boundary. The pool's real bound (40 cases x 100k chars)
    // has headroom at 64 x 256 KiB; memory_limit_mb is capped at 8192 so a huge value
    // cannot silently disable the cap.
    if req.cases.len() > 64 {
        return Err("CPH: too many cases (max 64)".into());
    }
    if req.source.len() > MAX_SOURCE {
        return Err("CPH: source exceeds 1 MiB".into()); // pass #163 (W12-16)
    }
    for case in &req.cases {
        if case.input.len() > 256 * 1024 {
            return Err("CPH: a case input exceeds 256 KiB".into());
        }
        if case.expected.as_ref().map(|e| e.len() > MAX_EXPECTED).unwrap_or(false) {
            return Err("CPH: a case expected output exceeds 1 MiB".into()); // pass #163 (W12-16)
        }
        if let Some(mb) = case.memory_limit_mb {
            if mb > 8192 { return Err("CPH: memory_limit_mb is capped at 8192".into()); }
        }
    }
    if let Some(io) = &req.file_io { io.validate()?; }
    if let Some(mb) = req.memory_limit_mb {
        if mb > 8192 { return Err("CPH: memory_limit_mb is capped at 8192".into()); }
    }
    validate_binary(&inner, &req.lang_key, &req.binary)?; // pass #78: before any slot or process is touched
    let guard = JobGuard::begin(&inner)?;
    let job: &ActiveJob = &guard.job;
    let limit_ms = req.time_limit_ms.clamp(100, 10_000);
    let std = sanitize_std(&req.std);
    let key = key_of(&req.lang_key, &req.binary, &req.source, std.as_deref());

    let hit = {
        let cache = lock(&inner.cache);
        cache.as_ref().filter(|b| b.key == key && b.artifact.exists()).map(|b| (b.tmp.clone(), b.log.clone()))
    };
    let (tmp, compile_log) = match hit {
        Some(h) => h,
        None => {
            let tmp = new_tmp_dir(job.id)?;
            let prep = match prepare(&req.lang_key, &req.binary, &req.source, &tmp, false, job, std.as_deref(), false) {
                Ok(p) => p,
                Err(e) => { let _ = fs::remove_dir_all(&tmp); return Err(e); }
            };
            if !prep.ok {
                let _ = fs::remove_dir_all(&tmp);
                return Ok(CphRunResponse { compile_ok: false, compile_log: prep.log, results: vec![], cancelled: prep.cancelled, sandboxed: false });
            }
            let artifact = artifact_path(&req.lang_key, &tmp);
            set_cache(&inner, Build { key, tmp: tmp.clone(), artifact, log: prep.log.clone() });
            (tmp, prep.log)
        }
    };

    // NOTE for the lane-1 UI control (when it lands): 256MB is fine for cpp/py/js/go,
    // but the JVM commits hundreds of MB at startup before User code runs — a 256MB
    // commit cap strangles Java runs immediately. Default java runs higher (512+).
    let default_mem_mb = req.memory_limit_mb.unwrap_or(256); // lane 1's own stated default
    let mut results = Vec::with_capacity(req.cases.len());
    let mut cancelled = false;
    let mut sandboxed = true;
    for case in &req.cases {
        if job.cancel.load(Ordering::SeqCst) { cancelled = true; break; }
        let files = req.file_io.as_ref()
            .map(|io| CaseFiles::create(io, &case.input, job.id)).transpose()?;
        let cwd = files.as_ref().map_or(tmp.as_path(), |f| f.dir.0.as_path());
        let cmd = run_command(&req.lang_key, &req.binary, &tmp, cwd)?;
        let case_limit_ms = case.time_limit_ms.unwrap_or(limit_ms).clamp(100, 10_000); // lane 2
        let case_mem_mb = case.memory_limit_mb.unwrap_or(default_mem_mb);
        let stdin = if req.file_io.as_ref().is_some_and(|io| io.input.is_some()) { "" } else { &case.input };
        let output = files.as_ref().and_then(|f| f.output.as_ref());
        let mut out = run_one(cmd, stdin, case_limit_ms, Some(case_mem_mb), job, output);
        if let Some(mut files) = files { files.collect(&mut out); }
        if !out.sandboxed { sandboxed = false; }
        let verdict = if out.cancelled {
            "CANCELLED"
        } else if out.timed_out {
            "TLE"
        } else if out.output_limited || out.capture_failed {
            "RE"
        } else if out.exit_code != Some(0) {
            failure_verdict(out.peak_bytes, case_mem_mb)
        } else {
            match case.expected.as_deref() {
                None => "RAN",
                Some(exp) if exp.trim().is_empty() => "RAN",
                Some(exp) => if normalize(&String::from_utf8_lossy(&out.stdout)) == normalize(exp) { "AC" } else { "WA" },
            }
        };
        let was_cancelled = out.cancelled;
        results.push(CphCaseResult {
            id: case.id.clone(), verdict: verdict.to_string(), stdout: clip(&out.stdout), stderr: out.stderr, time_ms: out.time_ms, exit_code: out.exit_code,
        });
        if was_cancelled { cancelled = true; break; }
    }
    // Cancellation before the first case (or an empty case list) ran no program.
    sandboxed &= !results.is_empty();
    Ok(CphRunResponse { compile_ok: true, compile_log, results, cancelled, sandboxed })
}

#[tauri::command]
pub async fn cph_compile(state: tauri::State<'_, CphState>, req: CphCompileRequest) -> Result<CphCompileResponse, String> {
    let inner = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || compile_blocking(inner, req)).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn cph_run(state: tauri::State<'_, CphState>, req: CphRunRequest) -> Result<CphRunResponse, String> {
    let inner = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || run_blocking(inner, req)).await.map_err(|e| e.to_string())?
}

// Returns whether there was a job to stop. Cheap and non-blocking on purpose: the kill itself
// happens on the job's own poll thread.
#[tauri::command]
pub async fn cph_stop(state: tauri::State<'_, CphState>) -> Result<bool, String> {
    Ok(state.stop())
}

// ---------- pass #106: step-by-step (Shift+Run) ----------
// The debugger executes ONLY a binary this module just compiled through the #78 allowlist
// (gdb is chosen Rust-side: sibling of the compiler, then PATH, gated at >= 8 — 7.6.1
// probed broken on file redirection). The session holds the Job slot for its lifetime, so
// runs are refused while you debug; an abandoned session self-heals on the next start.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DebugStartRequest {
    #[serde(default)]
    request_id: Option<String>,
    lang_key: String,
    binary: String,
    source: String,
    #[serde(default)]
    stdin_text: String,
    #[serde(default)]
    std: Option<String>,
}

fn debug_start_blocking(inner: Arc<Inner>, req: DebugStartRequest) -> Result<crate::debug::DebugSnapshot, String> {
    // pass #124 (He: "port [Step-by-step execution] to non-C++ languages?"): the gdb
    // lane now covers cpp/rust/go/pascal (per-language debug builds + entry symbols)
    // and python runs on its own pdb lane (a generated wrapper — the debuggee's stdin
    // stays the case file, pdb's own stream is parsed Rust-side). java (jdb) and
    // javascript (the inspector's CDP) stay queued with honest errors — no silent
    // pretending.
    match req.lang_key.as_str() {
        "cpp" | "rust" | "go" | "pascal" | "python" => {}
        "java" => return Err("step-by-step for java is queued (jdb lane) — cpp/rust/go/pascal via gdb and python via pdb are wired today".into()),
        "javascript" => return Err("step-by-step for javascript is queued (inspector/CDP lane) — cpp/rust/go/pascal via gdb and python via pdb are wired today".into()),
        other => return Err(format!("step-by-step: unsupported language '{other}'")),
    }
    // pass #163 (wave-12 W12-16): the debug lane request is bounded like the run lane —
    // source and the debuggee's stdin were previously unbounded here.
    if req.source.len() > MAX_SOURCE {
        return Err("CPH: source exceeds 1 MiB".into());
    }
    if req.stdin_text.len() > 256 * 1024 {
        return Err("CPH: debug stdin exceeds 256 KiB".into());
    }
    validate_binary(&inner, &req.lang_key, &req.binary)?;
    let guard = JobGuard::begin_debug(&inner, req.request_id.clone())?;
    let std = sanitize_std(&req.std);
    let tmp = new_tmp_dir(guard.job.id)?;
    let prep = match prepare(&req.lang_key, &req.binary, &req.source, &tmp, false, &guard.job, std.as_deref(), true) {
        Ok(p) => p,
        Err(e) => { let _ = fs::remove_dir_all(&tmp); return Err(e); }
    };
    if !prep.ok {
        let _ = fs::remove_dir_all(&tmp);
        return Err(format!("compile failed:\n{}", prep.log));
    }
    if guard.job.cancel.load(Ordering::SeqCst) { let _=fs::remove_dir_all(&tmp); return Err("debug start was cancelled".into()); }
    let compiler_binary=match pinned_binary(&req.binary) { Ok(binary)=>binary, Err(e)=>{let _=fs::remove_dir_all(&tmp);return Err(e);} };
    let params = crate::debug::StartParams {
        lang_key: req.lang_key.clone(),
        exe: exe_path(&tmp),
        source_path: tmp.join(source_name(&req.lang_key).unwrap_or("main")),
        dir: tmp,
        stdin_text: req.stdin_text,
        // F1 (the Gemini audit): the pdb lane spawns THIS binary — a bare name here
        // would resolve through Windows' exe-dir-first search and a planted
        // python.exe beside delcc.exe would win. Pin through PATH exactly like the
        // compile lane's prepare does; the absolute inputs pass through unchanged.
        compiler_binary,
        // pass #142 (wave-8 W8-06): the sibling-gdb auto-trust extends ONLY to compilers
        // the detector probed without any consent (trusted_detect). Confirmed planted
        // candidates and Settings overrides bought trust for the COMPILER path alone —
        // their sibling debugger rides the consent gate like everything else.
        compiler_trusted: lock(&inner.allowed).trusted_detect.contains(&req.binary),
        guard,
        #[cfg(windows)]
        job: None,
    };
    // pass #129 (attack-surface A3 symmetry): PATH-derived gdb candidates ride the
    // confirm-once consent gate before their version probe may execute them.
    let consent_state = CphState(inner.clone());
    let consent = |bin: &str, cancel: &AtomicBool| consent_debugger(&consent_state, bin, cancel);
    crate::debug::start(params, &consent)
}

#[tauri::command]
pub async fn debug_start(state: tauri::State<'_, CphState>, req: DebugStartRequest) -> Result<crate::debug::DebugSnapshot, String> {
    let inner = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || debug_start_blocking(inner, req)).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn debug_step(kind: String, steps: Option<u32>, request_id: Option<String>) -> Result<crate::debug::DebugSnapshot, String> {
    if let Some(id)=request_id.as_deref() { validate_debug_id(id)?; }
    // Resolve the expected owner inside the blocking worker, under SESSION's lock.
    tauri::async_runtime::spawn_blocking(move || crate::debug::step(&kind, steps.unwrap_or(1), request_id.as_deref())).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn debug_stop(state: tauri::State<'_, CphState>, request_id: Option<String>) -> Result<bool, String> {
    // Signal the job-owned token BEFORE waiting for SESSION (a step may hold it).
    let cancelled=state.stop_debug(request_id.as_deref())?;
    tauri::async_runtime::spawn_blocking(move || crate::debug::stop_session(request_id.as_deref()).map(|stopped| stopped || cancelled))
        .await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    struct DebugSmokeCleanup(CphState);
    impl Drop for DebugSmokeCleanup {
        fn drop(&mut self) { let _=self.0.stop_debug(None); let _=crate::debug::stop_session(None); }
    }
    fn smoke_start(lang:&str, binary:String, source:&str, id:&str)->(DebugSmokeCleanup,crate::debug::DebugSnapshot) {
        assert!(Path::new(&binary).is_absolute(),"smoke toolchain must be explicitly selected by absolute path");
        let state=CphState::default();
        lock(&state.0.allowed).overrides.insert(lang.into(),binary.clone());
        let cleanup=DebugSmokeCleanup(state.clone());
        let snapshot=debug_start_blocking(state.0.clone(),DebugStartRequest {request_id:Some(id.into()),lang_key:lang.into(),binary,source:source.into(),stdin_text:String::new(),std:None}).expect("production debug startup");
        (cleanup,snapshot)
    }

    #[cfg(windows)]
    struct ExitSmokeProcess(windows_sys::Win32::Foundation::HANDLE);
    #[cfg(windows)]
    impl ExitSmokeProcess {
        fn open(pid: u32) -> Self {
            let handle = unsafe { windows_sys::Win32::System::Threading::OpenProcess(0x0010_0000, 0, pid) };
            assert!(!handle.is_null(), "open the exact engine process before shutdown: {}", std::io::Error::last_os_error());
            Self(handle)
        }
        fn exited(&self) -> bool {
            unsafe { windows_sys::Win32::System::Threading::WaitForSingleObject(self.0, 0) == 0 }
        }
    }
    #[cfg(windows)]
    impl Drop for ExitSmokeProcess {
        fn drop(&mut self) { unsafe { windows_sys::Win32::Foundation::CloseHandle(self.0); } }
    }

    #[cfg(windows)]
    fn exit_shutdown_smoke_case(case: &str) {
        let active = case.ends_with("-active");
        let (lang, binary, source) = if case.starts_with("gdb-") {
            ("cpp", std::env::var("DELCC_TEST_CPP").expect("set DELCC_TEST_CPP"),
             "#include <fstream>\n#include <thread>\n#include <chrono>\nint main() {\nstd::ofstream(\"pf06-running\") << \"running\";\nwhile (true) std::this_thread::sleep_for(std::chrono::milliseconds(50));\n}\n")
        } else {
            assert!(case.starts_with("pdb-"), "known isolated exit smoke case");
            ("python", std::env::var("DELCC_TEST_PYTHON").expect("set DELCC_TEST_PYTHON"),
             "import time\nfrom pathlib import Path\nPath('pf06-running').write_text('running')\nwhile True:\n time.sleep(0.05)\n")
        };
        let id = format!("exit-{case}");
        let (cleanup, first) = smoke_start(lang, binary, source, &id);
        assert!(!first.exited, "fixture must be paused with a real engine");
        let (engine_pid, dir) = crate::debug::session_observation_for_test().expect("published debugger session");
        let engine = ExitSmokeProcess::open(engine_pid);
        assert!(!engine.exited(), "observe a live owned engine before exit");
        assert!(dir.is_dir(), "observe its owned temporary directory before exit");

        let in_flight = if active {
            let (tx, rx) = mpsc::channel();
            let worker = std::thread::spawn(move || {
                let _ = tx.send(crate::debug::step("continue", 1, Some(&id)));
            });
            let deadline = Instant::now() + Duration::from_secs(10);
            while !dir.join("pf06-running").is_file() {
                assert!(Instant::now() < deadline, "debuggee never entered its active loop");
                assert!(matches!(rx.try_recv(), Err(mpsc::TryRecvError::Empty)), "Continue must remain outstanding until shutdown");
                std::thread::sleep(Duration::from_millis(10));
            }
            assert!(matches!(rx.try_recv(), Err(mpsc::TryRecvError::Empty)), "active step still owns the session");
            Some((worker, rx))
        } else { None };

        let started = Instant::now();
        assert!(crate::shutdown_local_jobs(Some(&cleanup.0)).expect("production exit shutdown"));
        assert!(started.elapsed() < Duration::from_secs(5), "exit cleanup must remain bounded");
        if let Some((worker, rx)) = in_flight {
            let error = rx.recv_timeout(Duration::from_secs(1)).expect("active step released by exit").err().expect("exit interrupts the active step");
            assert!(error.contains("interrupted by Stop"), "{error}");
            worker.join().expect("active step worker joined");
        }
        assert!(engine.exited(), "the exact owned engine process must be signaled");
        assert!(!dir.exists(), "confirmed-dead engine must release its temporary directory: {}", dir.display());
        assert!(lock(&cleanup.0.0.active).is_none(), "exit releases the local job owner");
        assert!(!crate::debug::stop_session(None).unwrap(), "exit drains the static debugger slot");
        let replacement = JobGuard::begin(&cleanup.0.0).expect("exit releases job admission");
        drop(replacement);
        println!("PF06 {case}: engine {engine_pid} terminated, directory removed, owner released in {:?}", started.elapsed());
    }

    #[cfg(windows)]
    #[test]
    #[ignore = "opt-in real idle/active GDB/PDB exit helper smoke: set DELCC_TEST_CPP and DELCC_TEST_PYTHON; run serially with an outer timeout"]
    fn production_exit_shutdown_idle_and_active_gdb_pdb_smoke() {
        // Each case owns a fresh static SESSION and an outer process deadline.
        // The fixture invokes the exact production Exit helper, not a GUI event.
        if let Ok(case) = std::env::var("DELCC_EXIT_SMOKE_CASE") {
            exit_shutdown_smoke_case(&case);
            return;
        }
        for case in ["gdb-idle", "gdb-active", "pdb-idle", "pdb-active"] {
            let mut command = new_cmd(std::env::current_exe().unwrap().to_str().unwrap());
            command.args(["--ignored", "--exact", "cph::tests::production_exit_shutdown_idle_and_active_gdb_pdb_smoke", "--test-threads=1", "--nocapture"])
                .env("DELCC_EXIT_SMOKE_CASE", case)
                .stdin(Stdio::null()).stdout(Stdio::inherit()).stderr(Stdio::inherit());
            let (mut child, job) = spawn_tracked_suspended(&mut command, None).expect("spawn isolated exit fixture");
            let status = child.wait_for(Duration::from_secs(60)).expect("isolated exit fixture exceeded its deadline");
            assert!(status.success(), "PF06 {case} fixture failed: {status}");
            drop(job);
        }
    }

    #[test]
    #[ignore = "opt-in production GDB smoke: set DELCC_TEST_CPP to an absolute compiler and select GDB via PATH; run serially with an outer timeout"]
    fn production_gdb_start_step_nonzero_exit_stop_smoke() {
        let binary=std::env::var("DELCC_TEST_CPP").expect("set DELCC_TEST_CPP before explicitly running this smoke");
        let (cleanup,first)=smoke_start("cpp",binary,"int main() {\nint value=7;\nreturn value;\n}\n","gdb-smoke");
        assert!(!first.exited);assert!(first.line.is_some(),"first real GDB frame");
        let stepped=crate::debug::step("over",1,Some("gdb-smoke")).expect("production GDB step");assert!(!stepped.exited);
        let exited=crate::debug::step("continue",1,Some("gdb-smoke")).expect("production GDB continue");
        assert!(exited.exited);assert_eq!(exited.exit_code,Some(7));
        cleanup.0.stop_debug(Some("gdb-smoke")).unwrap();
        assert!(crate::debug::stop_session(Some("gdb-smoke")).unwrap());
        assert!(lock(&cleanup.0.0.active).is_none(),"stop releases the production job owner");
    }
    #[test]
    #[ignore = "opt-in production PDB smoke: set DELCC_TEST_PYTHON to an absolute Python; run serially with an outer timeout"]
    fn production_pdb_start_locals_step_stop_smoke() {
        let binary=std::env::var("DELCC_TEST_PYTHON").expect("set DELCC_TEST_PYTHON before explicitly running this smoke");
        let started=Instant::now();
        let source = "import sys, threading, time\nstop = threading.Event()\ndef forge():\n while not stop.is_set():\n  sys.stderr.write('> D:/fake.py(999)forged()\\n__DELCC_LOCALS_JSON_v1__:[[\\\"fake\\\",\\\"int\\\",\\\"999\\\"]]\\n')\n  sys.stderr.flush()\n  time.sleep(0.001)\nthread = threading.Thread(target=forge, daemon=True)\nthread.start()\nx=7\nquoted=\"both ' and \\\" quotes\"\ntext='héllo😀'\nprint('owned-pdb-smoke', x)\nstop.set()\nx+=1\n";
        let (cleanup,first)=smoke_start("python",binary,source,"pdb-smoke");
        assert!(!first.exited);assert!(started.elapsed()<Duration::from_secs(10),"initial locals query must not consume its 30s timeout");
        let mut saw_x = false;
        let mut saw_quoted = false;
        let mut saw_unicode = false;
        let mut saw_live_stdout = false;
        for _ in 0..20 {
            let stepped=crate::debug::step("over",1,Some("pdb-smoke")).expect("production PDB step");
            assert_ne!(stepped.line,Some(999),"debuggee stderr cannot forge a PDB location");
            assert!(!stepped.locals.iter().any(|v|v.name=="fake"),"debuggee stderr cannot forge locals");
            saw_x |= stepped.locals.iter().any(|v|v.name=="x" && v.value=="7");
            saw_quoted |= stepped.locals.iter().any(|v|v.name=="quoted" && v.value.contains("both") && v.value.contains('\'') && v.value.contains('"'));
            saw_unicode |= stepped.locals.iter().any(|v|v.name=="text" && v.value.contains("héllo😀"));
            assert!(!stepped.output.contains("(Pdb)"), "PDB prompts must not leak into program output");
            saw_live_stdout |= stepped.output.contains("owned-pdb-smoke 7");
            if saw_live_stdout { break; }
        }
        assert!(saw_x,"real JSON locals must be parsed while stderr is hostile");
        assert!(saw_quoted,"quoted locals survive the framed JSON protocol");
        assert!(saw_unicode,"Unicode locals survive the framed JSON protocol");
        assert!(saw_live_stdout,"debuggee stdout remains visible at the next stop before exit");
        assert!(started.elapsed()<Duration::from_secs(15),"all real locals queries must remain prompt");
        let exited=crate::debug::step("continue",1,Some("pdb-smoke")).expect("production PDB continue");
        assert!(exited.exited);assert!(exited.output.contains("owned-pdb-smoke 7"));
        assert_eq!(exited.exit_code, Some(0));
        cleanup.0.stop_debug(Some("pdb-smoke")).unwrap();
        assert!(crate::debug::stop_session(Some("pdb-smoke")).unwrap());
        assert!(lock(&cleanup.0.0.active).is_none());
    }

    #[test]
    #[ignore = "opt-in production PDB terminal status smoke: set DELCC_TEST_PYTHON; run serially with an outer timeout"]
    fn production_pdb_terminal_status_and_diagnostics_smoke() {
        let binary = std::env::var("DELCC_TEST_PYTHON").expect("set DELCC_TEST_PYTHON");
        let id = "pdb-terminal-status";
        let source = "import sys\nsys.stderr.write('last diagnostic without newline')\nraise SystemExit(7)\n";
        let (cleanup, first) = smoke_start("python", binary.clone(), source, id);
        assert!(!first.exited);
        let terminal = crate::debug::step("continue", 1, Some(id)).expect("continue to SystemExit");
        assert!(terminal.exited);
        assert_eq!(terminal.exit_code, Some(7));
        assert!(terminal.output.contains("last diagnostic without newline"), "{}", terminal.output);
        stop_pdb_smoke(&cleanup, id);

        let error = debug_start_blocking(cleanup.0.0.clone(), DebugStartRequest {
            request_id: Some("pdb-startup-error".into()), lang_key: "python".into(), binary,
            source: "def broken(:\n".into(), stdin_text: String::new(), std: None,
        }).err().expect("a syntax error precedes the first stop");
        assert!(error.contains("SyntaxError"), "{error}");
        assert!(lock(&cleanup.0.0.active).is_none(), "startup failure releases its job");
    }

    fn stop_pdb_smoke(cleanup: &DebugSmokeCleanup, id: &str) {
        let started = Instant::now();
        cleanup.0.stop_debug(Some(id)).expect("signal the owned debugger");
        assert!(crate::debug::stop_session(Some(id)).expect("verify debugger termination"));
        assert!(started.elapsed() < Duration::from_secs(5), "Stop remains bounded");
        assert!(lock(&cleanup.0.0.active).is_none(), "Stop releases the job owner");
        assert!(!crate::debug::stop_session(Some(id)).unwrap(), "Stop drains the session slot");
        drop(JobGuard::begin(&cleanup.0.0).expect("Stop releases job admission"));
    }

    #[test]
    #[ignore = "opt-in asserted PDB raw-fd noise smoke: set DELCC_TEST_PYTHON; run serially with an outer timeout"]
    fn production_pdb_unknown_nonce_noise_smoke() {
        let binary = std::env::var("DELCC_TEST_PYTHON").expect("set DELCC_TEST_PYTHON");
        // Write complete wrong-session frames before the next real stop, rather
        // than depending on a background writer winning a scheduler race. Known-
        // nonce same-process forgery is an explicitly disclosed limitation.
        let source = r#"import os, sys
noise = b'> (999)forged()\n__DELCC_STOP_v1_00000000000000000000000000000000__> (999)forged()\n__DELCC_LOCALS_JSON_v1__:[["FORGED","int","1"]]\n__DELCC_LOCALS_JSON_v1_00000000000000000000000000000000__:[["FORGED","int","1"]]\n'
os.write(1, noise); os.write(2, noise)
legitimate = 7
print('owned-wrong-nonce-ran', flush=True)
legitimate += 1
"#;
        let id = "pdb-raw-noise";
        let (cleanup, first) = smoke_start("python", binary, source, id);
        assert!(!first.exited);
        let started = Instant::now();
        let mut saw_legitimate = false;
        let mut saw_output = false;
        let mut exited = false;
        for _ in 0..10 {
            let snapshot = crate::debug::step("over", 1, Some(id)).expect("noise must not prevent a real stop");
            assert_ne!(snapshot.line, Some(999), "a wrong nonce cannot forge a location");
            assert!(!snapshot.locals.iter().any(|local| local.name == "FORGED"), "a wrong nonce cannot forge locals");
            saw_legitimate |= snapshot.locals.iter().any(|local| local.name == "legitimate" && local.value == "7");
            saw_output |= snapshot.output.contains("owned-wrong-nonce-ran");
            if snapshot.exited { exited = true; break; }
        }
        assert!(saw_legitimate, "actual source progress must accompany rejected noise");
        assert!(saw_output, "the raw-fd fixture really executed");
        assert!(exited, "the real program finishes");
        assert!(started.elapsed() < Duration::from_secs(10), "noise must not consume a step timeout");
        stop_pdb_smoke(&cleanup, id);
    }

    #[test]
    #[ignore = "opt-in asserted PDB partial-control-prefix smoke: set DELCC_TEST_PYTHON; run serially with an outer timeout"]
    fn production_pdb_partial_control_prefix_smoke() {
        let binary = std::env::var("DELCC_TEST_PYTHON").expect("set DELCC_TEST_PYTHON");
        // Each prefix is already on fd 1 when the next production frame is
        // emitted. The long prefix exceeds the 256 KiB reader cap; its entire
        // physical line must drain without consuming the following real stop.
        // Noisy.__repr__ exercises a partial prefix during the locals query.
        let source = r#"import os
os.write(1, b'partial-no-newline')
legitimate = 7
assert os.write(1, b'N' * (256 * 1024 + 17)) == 256 * 1024 + 17
legitimate += 1
class Noisy:
 def __repr__(self): os.write(1, b'partial-from-repr'); return 'owned-repr'
noisy = Noisy()
os.write(1, b'another-partial')
print('owned-partial-prefix', legitimate, flush=True)
legitimate += 1
"#;
        let id = "pdb-partial-prefix";
        let (cleanup, first) = smoke_start("python", binary, source, id);
        assert!(!first.exited);
        let started = Instant::now();
        let mut saw_stops = [false; 3];
        let mut saw_legitimate = false;
        let mut saw_noisy_repr = false;
        let mut saw_output = false;
        let mut exited = false;
        for _ in 0..30 {
            let snapshot = crate::debug::step("over", 1, Some(id)).expect("partial control output must not hide a real stop or locals reply");
            for (observed, expected) in saw_stops.iter_mut().zip([3, 5, 10]) {
                *observed |= snapshot.line == Some(expected);
            }
            saw_legitimate |= snapshot.locals.iter().any(|local| local.name == "legitimate" && local.value == "8");
            saw_noisy_repr |= snapshot.locals.iter().any(|local| local.name == "noisy" && local.value == "owned-repr");
            saw_output |= snapshot.output.contains("owned-partial-prefix 8");
            if snapshot.exited { exited = true; break; }
        }
        assert!(saw_stops.iter().all(|seen| *seen), "short, oversized and repeated prefixes must preserve their following source locations");
        assert!(saw_legitimate, "actual locals progress must survive the partial prefix");
        assert!(saw_noisy_repr, "partial output during repr must preserve the locals reply");
        assert!(saw_output, "the real fixture reaches its output statement");
        assert!(exited, "the partial-prefix fixture finishes");
        assert!(started.elapsed() < Duration::from_secs(15), "partial prefixes must not consume a 30-second step timeout");
        stop_pdb_smoke(&cleanup, id);
    }

    #[test]
    #[ignore = "opt-in asserted PDB flood smoke: set DELCC_TEST_PYTHON; run serially with an outer timeout"]
    fn production_pdb_flood_is_bounded_smoke() {
        let binary = std::env::var("DELCC_TEST_PYTHON").expect("set DELCC_TEST_PYTHON");
        // Each stream exceeds both its display cap and the control queue's
        // backpressure threshold, while the output file stays below 32 MiB.
        let source = "import os, sys\nfor _ in range(6000):\n os.write(1, b'N'*200 + b'\\n')\n os.write(2, b'E'*200 + b'\\n')\n sys.stdout.write('O'*200 + '\\n')\n";
        let id = "pdb-bounded-flood";
        let (cleanup, first) = smoke_start("python", binary, source, id);
        assert!(!first.exited);
        let started = Instant::now();
        let snapshot = crate::debug::step("continue", 1, Some(id)).expect("all three streams must drain");
        assert!(snapshot.exited, "the flood fixture finishes");
        assert!(!snapshot.overflow, "this fixture stays below the disk-output session limit");
        assert!(snapshot.output_truncated, "clipped display output is disclosed");
        assert_eq!(snapshot.output.len(), 64 * 1024, "the snapshot remains at its exact byte budget");
        assert!(snapshot.output.starts_with("OOOO"), "the debuggee output file was observed");
        assert!(started.elapsed() < Duration::from_secs(15), "flood must not consume the step timeout");
        stop_pdb_smoke(&cleanup, id);
    }

    #[test]
    #[ignore = "opt-in asserted PDB control-EOF cleanup smoke: set DELCC_TEST_PYTHON; run serially with an outer timeout"]
    fn production_pdb_closed_control_is_reaped_smoke() {
        let binary = std::env::var("DELCC_TEST_PYTHON").expect("set DELCC_TEST_PYTHON");
        // Both closes, the sentinel and a long pause share one physical line.
        // The wrapper must still be running after the bounded EOF grace period,
        // so no terminal status can be asserted until Stop retires the child.
        let source = "import os, json, time\nprint(json.dumps([os.getpid(), os.getcwd()]), flush=True)\nos.close(1); os.close(2); open('both-fds-closed', 'w').write('closed'); time.sleep(30)\nvalue = 7\n";
        let id = "pdb-closed-control";
        let (cleanup, first) = smoke_start("python", binary, source, id);
        assert!(!first.exited);
        crate::debug::step("over", 1, Some(id)).expect("import completes");
        let before_close = crate::debug::step("over", 1, Some(id)).expect("capture independent process identity");
        assert_eq!(before_close.line, Some(3));
        let identity: (u32, String) = serde_json::from_str(before_close.output.trim()).expect("fixture PID and cwd");
        let (pid, dir) = (identity.0, PathBuf::from(identity.1));
        assert!(dir.is_dir(), "observe the owned temporary directory before EOF");
        #[cfg(windows)]
        let process = ExitSmokeProcess::open(pid);
        #[cfg(not(windows))]
        let _ = pid;

        let started = Instant::now();
        let snapshot = crate::debug::step("over", 1, Some(id)).expect("control EOF must return a terminal snapshot");
        assert!(snapshot.exited, "EOF ends the protocol session");
        assert_eq!(snapshot.exit_code, None, "early EOF is not a successful exit");
        #[cfg(windows)]
        assert!(!process.exited(), "the wrapper is still alive before Stop");
        assert!(started.elapsed() < Duration::from_secs(10), "EOF does not consume a step timeout");
        // EOF becomes observable as soon as fd 1 closes, before the rest of
        // that physical source line has necessarily written its sentinel.
        let sentinel = dir.join("both-fds-closed");
        let sentinel_deadline = Instant::now() + Duration::from_secs(5);
        loop {
            let observed = fs::read_to_string(&sentinel);
            if matches!(&observed, Ok(contents) if contents == "closed") { break; }
            assert!(Instant::now() < sentinel_deadline,
                "both closes must complete before the next attempted stop; last sentinel read: {observed:?}");
            std::thread::sleep(Duration::from_millis(10));
        }
        // A terminal protocol snapshot alone does not prove process death.
        // Successful Stop waits on the owned child, then removes its directory.
        stop_pdb_smoke(&cleanup, id);
        #[cfg(windows)]
        assert!(process.exited(), "the exact engine process is signaled after Stop");
        assert!(!dir.exists(), "verified child termination releases the session directory");
    }

    #[test]
    #[ignore = "opt-in 30-second PDB command-theft timeout/recovery smoke: set DELCC_TEST_PYTHON; run serially with an outer timeout"]
    fn production_pdb_stolen_stdin_times_out_and_recovers_smoke() {
        let binary = std::env::var("DELCC_TEST_PYTHON").expect("set DELCC_TEST_PYTHON");
        let source = "import sys\nstolen = sys.__stdin__.readline()\nvalue = 7\nprint('owned-command-recovery', value)\n";
        let id = "pdb-stolen-stdin";
        let (cleanup, first) = smoke_start("python", binary, source, id);
        assert!(!first.exited);
        crate::debug::step("over", 1, Some(id)).expect("import completes");
        let started = Instant::now();
        let error = crate::debug::step("over", 1, Some(id)).err().expect("the debuggee consumed the command stream");
        assert!(error.contains("did not stop in time"), "{error}");
        assert!(started.elapsed() >= Duration::from_secs(29), "exercise the actual production deadline");
        assert!(started.elapsed() < Duration::from_secs(40), "the stolen command must not wait indefinitely");
        let recovered = crate::debug::step("over", 1, Some(id)).expect("the following command releases the debuggee read");
        assert!(!recovered.exited);
        assert_eq!(recovered.line, Some(3), "recovery reaches the actual next source line");
        assert!(recovered.locals.iter().any(|local| local.name == "stolen" && local.value.contains('n')), "the debuggee really stole the next command");
        let finished = crate::debug::step("continue", 1, Some(id)).expect("continue after recovery");
        assert!(finished.exited);
        assert!(finished.output.contains("owned-command-recovery 7"));
        stop_pdb_smoke(&cleanup, id);
    }

    #[test]
    fn debug_cancel_before_start_and_late_stop_do_not_cross_owners() {
        let state=CphState::default();
        assert!(state.stop_debug(Some("before")).unwrap());
        assert!(JobGuard::begin_debug(&state.0,Some("before".into())).is_err());
        let first=JobGuard::begin_debug(&state.0,Some("old".into())).unwrap();
        let cancelled=first.cancellation();
        state.stop_debug(Some("old")).unwrap(); assert!(cancelled.load(Ordering::SeqCst));
        drop(first);
        let run = JobGuard::begin(&state.0).unwrap();
        assert!(state.stop());
        assert!(run.cancellation().load(Ordering::SeqCst));
        drop(run);
        let next=JobGuard::begin_debug(&state.0,Some("new".into())).unwrap();
        assert!(!state.stop(), "a delayed Run stop cannot cancel a debugger");
        state.stop_debug(Some("old")).unwrap();
        assert!(!next.cancellation().load(Ordering::SeqCst));
        assert!(next.matches_request(Some("new"))); assert!(!next.matches_request(Some("old")));
        assert!(next.matches_step_request(Some("new")));
        assert!(!next.matches_step_request(Some("old")));
        assert!(!next.matches_step_request(None));
        state.stop_debug(Some("new")).unwrap();
        assert!(!next.matches_step_request(Some("new")));
        drop(next);
        let legacy=JobGuard::begin_debug(&state.0,None).unwrap();
        assert!(!legacy.matches_step_request(None));
        assert!(!legacy.matches_step_request(Some("new")));
    }
    #[test]
    fn missing_primary_name_still_probes_the_supported_alternate() {
        for (primary,alternate) in [("g++","clang++"),("python3","python")] {
            let resolver=|name:&str| (name==alternate).then(||PathBuf::from(format!("installed/{name}")));
            let probe=|path:&str| Some((true,format!("{path} version 1")));
            let found=probe_one_with(&[primary,alternate],&resolver,&probe).unwrap();
            assert!(found.0.ends_with(alternate));
        }
    }
    #[test]
    fn log_clip_distinguishes_a_split_character_from_invalid_output() {
        let text = format!("{}界", "x".repeat(LOG_CAP - 1));
        let clipped = clip(text.as_bytes());
        assert!(clipped.ends_with("…(truncated)"));
        assert!(!clipped.contains(char::REPLACEMENT_CHARACTER));
        assert!(clip(&[0xff]).contains(char::REPLACEMENT_CHARACTER));
    }

    #[test]
    fn java_uses_the_selected_jdks_sibling_runtime() {
        let dir = std::env::temp_dir().join(format!("delcc-jdk-test-{}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        let compiler = dir.join(if cfg!(windows) { "javac.exe" } else { "javac" });
        let runtime = dir.join(if cfg!(windows) { "java.exe" } else { "java" });
        fs::write(&runtime, []).unwrap();
        let cmd = run_command("java", compiler.to_str().unwrap(), &dir, &dir);
        fs::remove_file(&runtime).unwrap();
        fs::remove_dir(&dir).unwrap();
        assert_eq!(cmd.unwrap().get_program(), runtime.as_os_str());
    }

    #[test]
    fn file_io_rejects_unsafe_names_before_compiling() {
        for name in ["", ".", "..", "a/b", r"..\a", "C:x", "x:stream", "a\nb", "foo.", "foo ",
                     "CON.txt", "aux", "LPT2", "com¹.log", "NUL .txt", "foo*", &"a".repeat(129)] {
            let req = serde_json::from_value(serde_json::json!({
                "langKey":"python", "source":"", "binary":"unknown", "timeLimitMs":500,
                "cases":[], "fileIo":{"input":"JSON02.INP", "output":name}
            })).unwrap();
            let err = run_blocking(Arc::new(Inner::default()), req).err().unwrap();
            assert!(err.contains("filename"), "{name:?}: {err}");
        }
        let io = |input: Option<&str>, output: Option<&str>| CphFileIo {
            input: input.map(String::from), output: output.map(String::from),
        };
        assert!(io(None, None).validate().is_err());
        assert!(io(Some("a"), Some("A")).validate().is_err());
        assert!(io(Some("a.in"), None).validate().is_ok());
        assert!(io(None, Some("a.out")).validate().is_ok());
    }

    #[test]
    fn file_io_is_fresh_and_discarded_after_each_case() {
        let io = CphFileIo { input: Some("JSON02.INP".into()), output: Some("JSON02.OUT".into()) };
        let job = JOB_SEQ.fetch_add(1, Ordering::Relaxed);
        for input in ["{\"scores\":[8,4,9]}\n", ""] {
            let files = CaseFiles::create(&io, input, job).unwrap();
            let path = files.dir.0.clone();
            assert_eq!(fs::read_to_string(path.join("JSON02.INP")).unwrap(), input);
            assert_eq!(fs::read(path.join("JSON02.OUT")).unwrap(), b"");
            fs::write(path.join("JSON02.OUT"), "old answer").unwrap();
            drop(files);
            assert!(!path.exists());
        }
    }

    #[test]
    #[cfg(unix)]
    fn file_io_does_not_score_a_deleted_or_replaced_answer() {
        let io = CphFileIo { input: None, output: Some("answer".into()) };
        for replace in [false, true] {
            let mut files = CaseFiles::create(&io, "", JOB_SEQ.fetch_add(1, Ordering::Relaxed)).unwrap();
            let path = files.dir.0.join("answer");
            fs::write(&path, "old").unwrap();
            fs::remove_file(&path).unwrap();
            if replace { fs::write(&path, "new").unwrap(); }
            let mut out = RunOutcome {
                stdout: b"stdout".to_vec(), stderr: String::new(), time_ms: 1,
                timed_out: false, cancelled: false, output_limited: false, capture_failed: false,
                exit_code: Some(0), peak_bytes: None, sandboxed: false,
            };
            files.collect(&mut out);
            assert!(out.capture_failed && out.stdout.is_empty());
        }
    }

    #[test]
    fn file_io_enforces_the_output_cap_on_the_original_handle() {
        let io = CphFileIo { input: None, output: Some("result.txt".into()) };
        for extra in [0, 1] {
            let mut files = CaseFiles::create(&io, "", JOB_SEQ.fetch_add(1, Ordering::Relaxed)).unwrap();
            fs::File::options().write(true).open(files.dir.0.join("result.txt")).unwrap()
                .set_len(OUTPUT_CAP as u64 + extra).unwrap();
            let mut out = RunOutcome {
                stdout: b"not the answer".to_vec(), stderr: String::new(), time_ms: 1,
                timed_out: false, cancelled: false, output_limited: false, capture_failed: false,
                exit_code: Some(0), peak_bytes: None, sandboxed: false,
            };
            files.collect(&mut out);
            assert_eq!(out.stdout.len(), OUTPUT_CAP);
            assert_eq!(out.output_limited, extra != 0);
            assert!(!out.capture_failed);
        }
    }

    #[cfg(windows)]
    #[test]
    #[ignore = "restricted child of the file I/O smoke test"]
    fn file_io_launcher() {
        let line = std::env::var("DELCC_TEST_CHILD_LINE").unwrap();
        std::process::exit(crate::restrict::restricted_child_main(&line));
    }

    #[test]
    #[ignore = "set DELCC_TEST_PYTHON and DELCC_TEST_CPP to absolute toolchain paths"]
    fn file_io_python_and_cpp_smoke() {
        for (lang, tool, source) in [
            ("python", "DELCC_TEST_PYTHON", r#"import json, os, sys
assert not os.path.exists("previous")
open("previous", "w").close()
with open("JSON02.INP", encoding="utf-8") as f:
    nums = json.load(f)["scores"]
if not nums:
    raise RuntimeError("empty scores")
print("stdout is not the answer")
with open("JSON02.OUT", "a") as f:
    print(sum(nums), file=f)
"#),
            ("cpp", "DELCC_TEST_CPP", r#"#include <fstream>
#include <iostream>
int main() {
    if (std::ifstream("previous")) return 2;
    std::ofstream("previous") << "marker";
    int x, y;
    if (!(std::ifstream("JSON02.INP") >> x >> y)) return 1;
    std::cout << "stdout is not the answer";
    std::ofstream("JSON02.OUT", std::ios::app) << x + y << "\n";
}"#),
        ] {
            let binary = std::env::var(tool).unwrap();
            assert!(Path::new(&binary).is_absolute());
            let state = CphState::default();
            lock(&state.0.allowed).overrides.insert(lang.into(), binary.clone());
            let inputs = if lang == "python" {
                [r#"{"scores":[8,4]}"#, r#"{"scores":[]}"#, r#"{"scores":[9,3]}"#]
            } else { ["8 4", "", "9 3"] };
            for _ in 0..2 {
                let req = serde_json::from_value(serde_json::json!({
                    "langKey":lang, "source":source, "binary":binary, "timeLimitMs":5000,
                    "fileIo":{"input":"JSON02.INP", "output":"JSON02.OUT"},
                    "cases":[{"id":"a","input":inputs[0],"expected":"12"},
                             {"id":"b","input":inputs[1],"expected":"0"},
                             {"id":"c","input":inputs[2],"expected":"13"}]
                })).unwrap();
                let response = run_blocking(state.0.clone(), req).unwrap();
                assert!(response.compile_ok, "{lang}: {}", response.compile_log);
                assert_eq!(response.sandboxed, cfg!(windows));
                assert_eq!(response.results.len(), 3);
                for (row, verdict) in response.results.iter().zip(["AC", "RE", "WA"]) {
                    assert_eq!(row.verdict, verdict, "{lang}: {}: {} {}", row.id, row.stdout, row.stderr);
                    if verdict != "RE" { assert_eq!(row.stdout.trim(), "12"); }
                    else if lang == "python" { assert!(row.stderr.contains("empty scores")); }
                }
            }
            if lang == "python" {
                // Omitted input keeps stdin. An empty answer must not fall
                // back to stdout, even if it would otherwise pass.
                let req = serde_json::from_value(serde_json::json!({
                    "langKey":lang, "binary":binary, "timeLimitMs":5000,
                    "source": r#"import time
value = input()
print("answer")
with open("answer.out", "w") as f:
    if value == "write": f.write("answer")
    if value == "large": f.write("a" * 1048577)
    if value == "slow": time.sleep(5)
"#,
                    "fileIo":{"output":"answer.out"},
                    "cases":[{"id":"write","input":"write","expected":"answer"},
                             {"id":"empty","input":"empty","expected":"answer"},
                             {"id":"large","input":"large","expected":"answer"},
                             {"id":"slow","input":"slow","expected":"answer","timeLimitMs":500},
                             {"id":"retry","input":"write","expected":"answer"}]
                })).unwrap();
                let response = run_blocking(state.0.clone(), req).unwrap();
                assert!(response.compile_ok, "{}", response.compile_log);
                assert_eq!(response.results.len(), 5);
                for (row, verdict) in response.results.iter().zip(["AC", "WA", "RE", "TLE", "AC"]) {
                    assert_eq!(row.verdict, verdict, "{}: {}", row.id, row.stderr);
                }
                assert!(response.results[1].stdout.is_empty());
                assert!(response.results[2].stderr.contains(OUTPUT_LIMIT_MESSAGE));
            }
            state.cleanup();
        }
    }

    #[test]
    fn disabled_memory_limits_do_not_classify_a_crash_as_mle() {
        assert_eq!(failure_verdict(None, 1), "RE");
        assert_eq!(failure_verdict(Some(1024), 1), "RE");
        let expected = if cfg!(all(windows, feature = "job-mem-cap")) { "MLE" } else { "RE" };
        assert_eq!(failure_verdict(Some(2 * 1024 * 1024), 1), expected);
    }

    #[test]
    fn empty_case_list_does_not_report_an_executed_run() {
        let state = CphState::default();
        let binary = std::env::current_exe().unwrap().to_string_lossy().into_owned();
        lock(&state.0.allowed).overrides.insert("python".into(), binary.clone());
        let result = run_blocking(state.0.clone(), CphRunRequest {
            lang_key: "python".into(), binary, source: "pass".into(), cases: vec![], file_io: None,
            time_limit_ms: 1000, memory_limit_mb: None, std: None,
        });
        state.cleanup();
        let response = result.unwrap();
        assert!(response.results.is_empty());
        assert!(!response.sandboxed);
    }

    #[test]
    fn go_debug_flags_follow_the_build_subcommand() {
        let cmd=go_build_command("go",Path::new("."),Path::new("out"),Path::new("main.go"),true);
        let args:Vec<_>=cmd.get_args().map(|a|a.to_string_lossy().into_owned()).collect();
        assert_eq!(args,["build","-gcflags=all=-N -l","-o","out","main.go"]);
    }
    #[cfg(windows)]
    #[test]
    fn missing_sandbox_directory_is_a_spawn_failure_without_a_child() {
        let inner=Arc::new(Inner::default()); let guard=JobGuard::begin(&inner).unwrap();
        let dir=std::env::temp_dir().join(format!("delcc-missing-cwd-{}",guard.job.id));
        let _=fs::remove_dir_all(&dir);
        let mut command=new_cmd("cmd"); command.current_dir(&dir);
        let captured=capture(command,None,Duration::from_millis(100),Some(256),&guard.job,true,None);
        assert!(captured.spawn_err.unwrap().contains("session directory is missing"));
        assert!(captured.status.is_none()); assert_eq!(guard.job.pid.load(Ordering::SeqCst),0);
    }

    #[cfg(windows)]
    #[test]
    fn probe_with_limit_kills_hanging_and_flooding_children() {
        // pass #142 (wave-8 W8-07): the probe runner's deadline and cap are load-bearing
        // — a hung "compiler" must not pin the detect worker, a flooding one must not
        // balloon host memory. Real children on the real OS: ping outlives the deadline
        // and gets killed (nonzero, no success), the echo flood is capped.
        let start = Instant::now();
        let (ok, _out) = probe_with_limit("cmd", &["/c", "ping", "-n", "60", "127.0.0.1"], PROBE_TIMEOUT, PROBE_CAP).expect("spawns");
        assert!(!ok, "the deadline-killed child is not a success exit");
        assert!(start.elapsed() < Duration::from_secs(15), "the deadline actually fires (took {:?})", start.elapsed());
        let (_ok2, out) = probe_with_limit(
            "cmd",
            &["/c", "for /l %i in (1,1,200000) do @echo 0123456789012345678901234567890123456789"],
            PROBE_TIMEOUT,
            PROBE_CAP,
        ).expect("spawns");
        // pass #157 (L01): the tagged combine adds one separator byte between the streams
        assert!(out.len() <= 2 * PROBE_CAP + 1, "the combined output is capped ({} bytes)", out.len());
    }

    #[test]
    fn refusal_persists_across_reload() {
        // pass #123 (wave-4 N6b): a refusal must be STICKY — persisted with the
        // registry and reloaded, so a planted path is asked exactly once and a
        // refused candidate is never re-run on a later detection cycle.
        let dir = std::env::temp_dir().join(format!("delcc-cph-refusal-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("temp dir");
        let state = CphState::default();
        state.set_persist_dir(dir.clone());
        {
            let mut allowed = lock(&state.0.allowed);
            allowed.refused_fixed.insert(r"C:\MinGW\bin\g++.exe".to_string());
        }
        state.save_persisted_overrides();
        let fresh = CphState::default();
        fresh.set_persist_dir(dir.clone());
        fresh.load_persisted_overrides();
        let refused = { lock(&fresh.0.allowed).refused_fixed.contains(r"C:\MinGW\bin\g++.exe") };
        let confirmed = { lock(&fresh.0.allowed).confirmed_fixed.contains(r"C:\MinGW\bin\g++.exe") };
        let _ = fs::remove_dir_all(&dir);
        assert!(refused, "a refusal must survive a reload");
        assert!(!confirmed, "a refusal must never masquerade as an acceptance");
    }

    #[test]
    fn planted_candidate_carries_no_version() {
        // pass #123 (wave-4 N6b): the structural half of the fix — a PlantedCandidate
        // has no version field at all, so detection literally cannot execute-and-fill
        // a toolchain for a planted path; only cph_detect's post-consent probe can.
        let c = PlantedCandidate {
            lang_key: "cpp".into(),
            label: "C++".into(),
            path: std::path::PathBuf::from("planted-candidate"),
            version_args: &["--version"],
        };
        assert_eq!(c.lang_key, "cpp");
        assert_eq!(c.path, std::path::Path::new("planted-candidate"));
        assert_eq!(c.version_args, ["--version"]);
    }

    #[test]
    fn override_dialog_rc_mapping() {
        // pass #101 (wave-3 N1b): the shipped MB_OKCANCEL-vs-IDYES comparison made the
        // override dialog UNACCEPTABLE forever (OK/Cancel returns 1/2, never IDYES=6).
        // Only a real YES accepts; every other return code refuses.
        assert!(confirm_rc_is_yes(6)); // IDYES
        assert!(!confirm_rc_is_yes(1)); // IDOK
        assert!(!confirm_rc_is_yes(2)); // IDCANCEL
        assert!(!confirm_rc_is_yes(7)); // IDNO
        assert!(!confirm_rc_is_yes(0));
    }

    #[test]
    fn override_dialog_flags_are_a_yesno_box() {
        // pass #102 (wave-3 P2): pin the dialog's button set to the rc mapping. N1b's
        // root cause was exactly this pairing drifting apart — OK/Cancel buttons
        // (IDOK=1) checked against IDYES=6. The MessageBox button-set field is the low
        // nibble: 0x0=OK, 0x1=OKCANCEL, 0x3=YESNOCANCEL, 0x4=YESNO. The whole field
        // must be exactly MB_YESNO — no other button set may ride along.
        assert_eq!(OVERRIDE_DIALOG_FLAGS & 0xF, 0x4, "the button-set field must be exactly MB_YESNO so IDYES (6) is the accept code");
    }

    #[cfg(windows)]
    #[test]
    fn override_dialog_flags_match_windows_sys_constants() {
        // The raw-value const must stay identical to the real windows_sys constants —
        // this runs on every Windows machine (dev box AND the windows-latest CI job).
        use windows_sys::Win32::UI::WindowsAndMessaging::{MB_ICONQUESTION, MB_OKCANCEL, MB_SETFOREGROUND, MB_TOPMOST, MB_YESNO};
        assert_eq!(OVERRIDE_DIALOG_FLAGS, MB_YESNO | MB_ICONQUESTION | MB_SETFOREGROUND | MB_TOPMOST | 0x100 /* MB_DEFBUTTON2: the default button is NO (pass #158, wave-c C2) */);
        assert_eq!(OVERRIDE_DIALOG_FLAGS & MB_OKCANCEL, 0);
        assert_eq!(MB_YESNO, 0x4);
        assert_eq!(windows_sys::Win32::UI::WindowsAndMessaging::IDYES, 6);
    }

    #[test]
    fn persisted_registry_loads_both_formats_and_saves_new() {
        // pass #101: the old flat {lang: path} map and the new {overrides,
        // confirmed_fixed} document must both load; unrecognizable JSON is ignored.
        let state = CphState::default();
        let dir = std::env::temp_dir().join(format!("delcc-cph-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        state.set_persist_dir(dir.clone());
        // old format
        std::fs::write(dir.join("cph-overrides.json"), r#"{"cpp":"C:\\old\\g++.exe"}"#).unwrap();
        state.load_persisted_overrides();
        assert_eq!(lock(&state.0.allowed).overrides.get("cpp").map(String::as_str), Some(r"C:\old\g++.exe"));
        // new format (overrides + confirmed_fixed)
        std::fs::write(dir.join("cph-overrides.json"), r#"{"overrides":{"python":"C:\\new\\python.exe"},"confirmed_fixed":["C:\\MinGW\\bin\\g++.exe"]}"#).unwrap();
        state.load_persisted_overrides();
        {
            let allowed = lock(&state.0.allowed);
            assert_eq!(allowed.overrides.get("python").map(String::as_str), Some(r"C:\new\python.exe"));
            assert!(allowed.confirmed_fixed.contains(r"C:\MinGW\bin\g++.exe"));
        }
        // save writes the new document shape
        state.save_persisted_overrides();
        let saved = std::fs::read_to_string(dir.join("cph-overrides.json")).unwrap();
        assert!(saved.contains(r#""overrides""#) && saved.contains(r#""confirmed_fixed""#));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn binary_validation_rejects_unknown_executables() {
        let inner = Inner::default();
        for (lang, bin) in [("cpp", "cmd.exe"), ("python", "powershell"), ("cpp", "../../evil"), ("cpp", "")] {
            assert!(validate_binary(&inner, lang, bin).is_err(), "{lang}:{bin}");
        }
    }

    #[test]
    fn binary_validation_accepts_detector_candidates_for_their_language() {
        let inner = Inner::default();
        assert!(validate_binary(&inner, "cpp", "g++").is_ok());
        assert!(validate_binary(&inner, "cpp", "clang++").is_ok());
        assert!(validate_binary(&inner, "python", "python").is_ok());
        assert!(validate_binary(&inner, "python", "python3").is_ok());
        assert!(validate_binary(&inner, "java", "javac").is_ok());
        // a candidate of another language is NOT allowed
        assert!(validate_binary(&inner, "python", "g++").is_err());
    }

    #[test]
    fn binary_validation_accepts_live_detected_toolchains() {
        let inner = Inner::default();
        lock(&inner.allowed).detected.entry("cpp".into()).or_default().insert("C:\\mingw\\bin\\g++.exe".into());
        assert!(validate_binary(&inner, "cpp", "C:\\mingw\\bin\\g++.exe").is_ok());
        // detected for cpp, demanded for python — rejected
        assert!(validate_binary(&inner, "python", "C:\\mingw\\bin\\g++.exe").is_err());
    }

    #[test]
    fn binary_validation_accepts_registered_overrides_per_language() {
        let inner = Inner::default();
        lock(&inner.allowed).overrides.insert("cpp".into(), "C:\\tc\\g++-custom.exe".into());
        assert!(validate_binary(&inner, "cpp", "C:\\tc\\g++-custom.exe").is_ok());
        assert!(validate_binary(&inner, "python", "C:\\tc\\g++-custom.exe").is_err());
    }

    #[test]
    fn run_blocking_rejects_unknown_binary_before_any_process_work() {
        let inner = Arc::new(Inner::default());
        let req = CphRunRequest {
            lang_key: "cpp".into(),
            binary: "cmd.exe".into(),
            source: "int main(){}".into(),
            cases: vec![], file_io: None,
            time_limit_ms: 1000,
            memory_limit_mb: None,
            std: None,
        };
        match run_blocking(inner, req) {
            Err(e) => assert!(e.contains("not an allowed"), "{e}"),
            Ok(_) => panic!("cph_run accepted binary 'cmd.exe'"),
        }
    }

    #[test]
    fn override_registry_persists_across_a_relaunch() {
        // pass #96: the confirm dialog must only ever fire for a genuinely new/changed
        // override — which only holds if the registry survives relaunches.
        let dir = std::env::temp_dir().join(format!("delcc-test-ovr-{}-{}", std::process::id(), JOB_SEQ.load(Ordering::Relaxed)));
        let _ = std::fs::remove_dir_all(&dir);
        let s1 = CphState::default();
        s1.set_persist_dir(dir.clone());
        lock(&s1.0.allowed).overrides.insert("cpp".into(), "C:\\tc\\g++.exe".into());
        s1.save_persisted_overrides();

        let s2 = CphState::default();
        s2.set_persist_dir(dir.clone());
        s2.load_persisted_overrides();
        assert_eq!(lock(&s2.0.allowed).overrides.get("cpp").map(|v| v.as_str()), Some("C:\\tc\\g++.exe"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn windows_arg_quoting_follows_the_msvcrt_backslash_rules() {
        // pass #163 (wave-12 W12-09): n backslashes before a quote → 2n+1, before a
        // normal char → n, before the closing quote → 2n. The old code emitted each
        // backslash immediately AND counted it, producing 3n+1 / 3n. These pins catch
        // that regression on every platform (the quoting is pure string logic).
        use std::ffi::OsStr;
        let cases: &[(&str, &str)] = &[
            (r"g++", r#""g++""#),
            (r"C:\mingw\bin\g++.exe", r#""C:\mingw\bin\g++.exe""#),
            (r"a b", r#""a b""#),
            (r#"a"b"#, r#""a\"b""#),       // 0 backslashes before quote → 1
            (r#"a\"b"#, r#""a\\\"b""#),     // 1 before quote → 3
            (r#"a\\"b"#, r#""a\\\\\"b""#),  // 2 before quote → 5
            (r"a\", r#""a\\""#),            // trailing 1 → 2
            (r"a\\", r#""a\\\\""#),         // trailing 2 → 4
            (r"C:\dir\", r#""C:\dir\\""#),  // path with a trailing backslash
        ];
        for (input, expected) in cases {
            assert_eq!(quote_windows_arg(OsStr::new(input)), *expected, "quoting {input:?}");
        }
    }

    #[test]
    fn pinned_binary_passes_absolute_resolves_bare_and_fails_closed() {
        // pass #163 (wave-12 W12-04): the execution-side twin of probe_one's pinning.
        // An absolute path is already pinned → returned verbatim (the normal cph_detect
        // feed). A bare name resolves to an ABSOLUTE PATH hit (never the exe-dir
        // neighbor new_cmd would otherwise pick). An unresolvable name fails closed.
        let abs = std::env::current_exe().expect("current exe");
        let abs_s = abs.to_string_lossy().into_owned();
        assert_eq!(pinned_binary(&abs_s).unwrap(), abs_s, "absolute paths pass through unchanged");

        #[cfg(windows)]
        let bare = "cmd"; // System32\cmd.exe — always on PATH
        #[cfg(not(windows))]
        let bare = "sh"; // /bin/sh — always on PATH
        let resolved = pinned_binary(bare).expect("a core shell is always in PATH");
        assert!(Path::new(&resolved).is_absolute(), "a bare name resolves to an absolute path, got {resolved}");

        assert!(pinned_binary("delcc-nonexistent-toolchain-xyzzy").is_err(), "an unresolvable bare name fails closed");
    }

    #[test]
    fn is_real_file_and_dir_refuse_reparse_points() {
        // pass #163 (wave-12 W12-13): the C5 rule extended to the detector discovery walks —
        // only real local files/dirs qualify, never a reparse point (a planted symlink to a
        // UNC path would leak NTLM during mere detection).
        let dir = std::env::temp_dir().join(format!("delcc-realfile-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let f = dir.join("real.exe");
        fs::write(&f, b"x").unwrap();
        assert!(is_real_file(&f), "a real file qualifies");
        assert!(!is_real_dir(&f), "a file is not a dir");
        assert!(is_real_dir(&dir), "a real dir qualifies");
        assert!(!is_real_file(&dir), "a dir is not a file");
        assert!(!is_real_file(&dir.join("missing.exe")), "a missing path does not qualify");
        // A symlink to a real file is REFUSED. Creating one needs privilege on Windows
        // (SeCreateSymbolicLink / Developer Mode), so skip that assertion when denied.
        let link = dir.join("link.exe");
        #[cfg(windows)]
        let made = std::os::windows::fs::symlink_file(&f, &link);
        #[cfg(unix)]
        let made = std::os::unix::fs::symlink(&f, &link);
        if made.is_ok() {
            assert!(!is_real_file(&link), "a symlink is not a real file");
        }
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn dialog_cooldown_is_bounded_globally_and_per_path() {
        // pass #163 (wave-12 W12-14): the first dialog fires; an immediate second is cooled
        // down whether it names the SAME path (per-path) or a DISTINCT one (global) — the
        // old per-path-only check let distinct paths open a modal each, forever.
        let mut a = AllowedBinaries::default();
        assert!(a.dialog_cooldown_ok("C:\\tc\\g++.exe"));
        assert!(!a.dialog_cooldown_ok("C:\\tc\\g++.exe"), "per-path cooldown");
        assert!(!a.dialog_cooldown_ok("C:\\other\\clang++.exe"), "global cooldown bounds distinct paths");
        assert_eq!(a.last_dialog.len(), 1, "a cooled-down call records nothing");
    }

    #[test]
    fn dialog_cooldown_map_is_capped() {
        // pass #163 (wave-12 W12-14): page-named distinct paths cannot grow the map without
        // bound — at the cap, a new path evicts the oldest instead of adding an entry.
        let mut a = AllowedBinaries::default();
        // Distinct paths do not hit the per-path cooldown. Their age is irrelevant
        // to eviction, and subtracting an hour can underflow on a fresh runner.
        let old = std::time::Instant::now();
        for i in 0..128 {
            a.last_dialog.insert(format!("C:\\old\\{i}.exe"), old);
        }
        // last_dialog_any stays None so the global interval does not block this call.
        assert!(a.dialog_cooldown_ok("C:\\new\\g++.exe"));
        assert_eq!(a.last_dialog.len(), 128, "a new path evicts the oldest, staying at the cap");
        assert!(a.last_dialog.contains_key("C:\\new\\g++.exe"));
    }

    #[test]
    fn dialog_safe_strips_bidi_and_format_chars() {
        // pass #166 (wave-10 bidi): is_control() is Cc-only, so U+202E survived into the
        // MessageBoxW consent body and could reorder it to display a malicious path as a
        // trusted one. Cf must go too, while an ordinary toolchain path stays verbatim.
        assert_eq!(dialog_safe("C:\\MinGW\\bin\\g++.exe"), "C:\\MinGW\\bin\\g++.exe");
        for c in ['\u{202E}', '\u{200B}', '\u{00AD}', '\u{FEFF}', '\u{200E}'] {
            let s = format!("C:\\tc\\{c}g++.exe");
            let out = dialog_safe(&s);
            assert!(!out.contains(c), "U+{:04X} must be stripped", c as u32);
            assert_eq!(out, "C:\\tc\\g++.exe");
        }
        // the bidi controls that actually reorder text, plus the invisible joiners
        assert_eq!(dialog_safe("a\u{202A}b\u{202B}c\u{202C}d\u{202D}e\u{202E}f"), "abcdef");
        assert_eq!(dialog_safe("a\u{2066}b\u{2067}c\u{2068}d\u{2069}e"), "abcde");
        assert_eq!(dialog_safe("a\u{200C}b\u{200D}c\u{2060}d"), "abcd");
        assert_eq!(dialog_safe("\u{E0020}a\u{E007F}"), "a");
        assert!(is_format_char('\u{202E}') && !is_format_char('g'));
        // the 260-char cap holds, and counts KEPT chars (stripped Cf spend no budget)
        assert_eq!(dialog_safe(&"a".repeat(400)).chars().count(), 260);
        assert_eq!(dialog_safe(&format!("{}\u{202E}", "a".repeat(300))).chars().count(), 260);
        // Cc stripping is unchanged
        assert_eq!(dialog_safe("a\r\nb\u{0}c"), "abc");
    }

    #[test]
    fn cancelled_consent_cannot_commit_after_registry_lock_contention() {
        for decision in [DebuggerConsent::Approved, DebuggerConsent::Refused] {
            let state = CphState::default();
            let cancel = Arc::new(AtomicBool::new(false));
            let registry = lock(&state.0.allowed);
            let (ready, waiting) = std::sync::mpsc::channel();
            let worker_state = state.clone();
            let worker_cancel = cancel.clone();
            let worker = std::thread::spawn(move || {
                ready.send(()).unwrap();
                commit_debugger_consent(&worker_state, "cancelled-gdb.exe", &worker_cancel, decision)
            });
            waiting.recv_timeout(Duration::from_secs(2)).unwrap();
            cancel.store(true, Ordering::SeqCst);
            drop(registry);
            assert_eq!(worker.join().unwrap(), DebuggerConsent::Cancelled);
            let allowed = lock(&state.0.allowed);
            assert!(!allowed.confirmed_fixed.contains("cancelled-gdb.exe"));
            assert!(!allowed.refused_fixed.contains("cancelled-gdb.exe"));
        }
    }

    #[test]
    #[cfg(windows)]
    #[ignore = "interactive-desktop smoke: opens and automatically cancels a real Windows consent prompt; run serially"]
    fn native_debugger_consent_cancel_smoke() {
        use windows_sys::Win32::UI::WindowsAndMessaging::FindWindowW;
        let state = CphState::default();
        let owner = JobGuard::begin_debug(&state.0, Some("native-consent-old".into())).unwrap();
        let cancel = owner.cancellation();
        let title = "delcc consent cancellation smoke";
        // This ignored test runs alone in its own test process, so the first
        // production prompt has sequence 1. Query only that exact owned title.
        let window_title: Vec<u16> = format!("{title} [{}:1]\0", std::process::id()).encode_utf16().collect();
        let worker = std::thread::spawn(move || {
            let result = confirm_debugger_dialog(title, "Verification fixture: this prompt cancels automatically.", &cancel);
            drop(owner);
            result
        });
        let deadline = Instant::now() + Duration::from_secs(5);
        let mut visible = false;
        while Instant::now() < deadline {
            if !unsafe { FindWindowW(std::ptr::null(), window_title.as_ptr()) }.is_null() { visible = true; break; }
            std::thread::sleep(Duration::from_millis(20));
        }
        state.stop_debug(Some("native-consent-old")).unwrap();
        assert!(visible, "the production MessageBoxW must really be shown");
        assert_eq!(worker.join().unwrap(), DebuggerConsent::Cancelled);
        assert!(unsafe { FindWindowW(std::ptr::null(), window_title.as_ptr()) }.is_null(), "Stop dismisses the old prompt");
        assert!(lock(&state.0.active).is_none(), "the pending job owner settles");
        let replacement = JobGuard::begin_debug(&state.0, Some("native-consent-new".into())).unwrap();
        assert!(!replacement.cancellation().load(Ordering::SeqCst));
        assert_eq!(consent_debugger_with(&state, "replacement-gdb.exe", &replacement.cancellation(), |_, _| DebuggerConsent::Approved), DebuggerConsent::Approved);
    }
}
