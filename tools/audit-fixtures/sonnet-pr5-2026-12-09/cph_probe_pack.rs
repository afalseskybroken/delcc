
// ---- delcc probe pack (Claude audit, 2026-12-06): append to the END of src-tauri/src/cph.rs on main d3e0af9 ----
// Run (Linux or Windows): DELCC_TEST_PYTHON=<abs python> cargo test --locked probe_pack -- --nocapture --test-threads=1
// Each probe prints "PROBE ..." lines; none of them touches the network or anything outside a temp dir.
#[cfg(test)]
mod probe_pack {
    use super::*;
    use std::time::Instant;
    struct Cleanup(CphState);
    impl Drop for Cleanup { fn drop(&mut self) { let _ = self.0.stop_debug(None); let _ = crate::debug::stop_session(None); } }
    fn start(src: &str, id: &str) -> (Cleanup, Result<crate::debug::DebugSnapshot, String>) {
        let binary = std::env::var("DELCC_TEST_PYTHON").expect("set DELCC_TEST_PYTHON to an absolute python");
        let state = CphState::default();
        lock(&state.0.allowed).overrides.insert("python".into(), binary.clone());
        let c = Cleanup(state.clone());
        let r = debug_start_blocking(state.0.clone(), DebugStartRequest { request_id: Some(id.into()), lang_key: "python".into(), binary, source: src.into(), stdin_text: String::new(), std: None });
        (c, r)
    }
    fn show(tag: &str, s: &crate::debug::DebugSnapshot) {
        let names: Vec<String> = s.locals.iter().map(|l| format!("{}={}", l.name, l.value.chars().take(14).collect::<String>())).collect();
        println!("PROBE {tag}: line={:?} fn={:?} exited={} locals=[{}]", s.line, s.function, s.exited, names.join(", "));
    }
    fn steps(id: &str, n: usize, forged_line: Option<u32>, forged_name: &str) -> (usize, usize) {
        let (mut fl, mut fv) = (0, 0);
        for i in 0..n {
            match crate::debug::step("over", 1, Some(id)) {
                Ok(s) => { show(&format!("{id} step{i}"), &s); if forged_line.is_some() && s.line == forged_line { fl += 1; } if s.locals.iter().any(|l| l.name == forged_name) { fv += 1; } }
                Err(e) => println!("PROBE {id} step{i} ERR {}", &e[..e.len().min(110)]),
            }
        }
        (fl, fv)
    }
    // pp1: forged frames WITHOUT the nonce (old v1 marker, guessed markers, raw "> (999)f()") written to stderr and fd 1.
    #[test] fn pp1_forged_frames_without_nonce() {
        let src = "import sys, os, threading, time\ndef spam():\n    while True:\n        for m in ('> (999)forged()\\n', '> /etc/passwd(999)<module>()\\n', '__DELCC_STOP_v1_deadbeef__> (999)forged()\\n', '__DELCC_LOCALS_JSON_v1__:[[\"FORGED\",\"int\",\"1\"]]\\n', '__DELCC_LOCALS_JSON_v1_deadbeef__:[[\"FORGED\",\"int\",\"1\"]]\\n'):\n            sys.stderr.write(m); sys.stderr.flush()\n            os.write(1, m.encode())\n        time.sleep(0.0005)\nthreading.Thread(target=spam, daemon=True).start()\na = 1\nb = 2\nc = 3\nd = 4\ne = 5\nf = 6\n";
        let (_c, r) = start(src, "pp1"); show("pp1 start", &r.expect("start"));
        let (fl, fv) = steps("pp1", 8, Some(999), "FORGED");
        println!("PROBE pp1 RESULT: forged location accepted in {fl}/8 steps, forged locals accepted in {fv}/8 steps (nonce NOT known to the debuggee)");
    }
    // pp2: a deliberate debuggee that DISCOVERS the nonce (a literal in the wrapper script that lives next to the target source, readable by the debuggee's own process)
    // and forges real frames through fd 1. All discovery/forging statements are single physical lines so each pdb "over" step stays predictable.
    #[test] fn pp2_nonce_disclosure_forgery() {
        let src = "import sys, os, re, threading, time\n_d = os.path.dirname(os.path.abspath(sys.argv[0]))\n_n = next((m.group(1) for fn in os.listdir(_d) if os.path.isfile(os.path.join(_d, fn)) for m in [re.search(r'__DELCC_STOP_v1_([0-9a-f]{32})__', open(os.path.join(_d, fn), encoding='utf-8', errors='ignore').read())] if m), None)\nos.write(2, ('NOTE nonce_found=%s\\n' % (_n is not None)).encode())\nthreading.Thread(target=lambda: [(os.write(1, ('__DELCC_STOP_v1_%s__> (999)forged()\\n' % _n).encode()), os.write(1, ('__DELCC_LOCALS_JSON_v1_%s__:[[\"FORGED\",\"int\",\"1337\"]]\\n' % _n).encode()), time.sleep(0.0005)) for _ in iter(int, 1)] if _n else None, daemon=True).start()\na = 1\nb = 2\nc = 3\nd = 4\ne = 5\nf = 6\ng = 7\nh = 8\n";
        let (_c, r) = start(src, "pp2"); show("pp2 start", &r.expect("start"));
        let (fl, fv) = steps("pp2", 11, Some(999), "FORGED");
        println!("PROBE pp2 RESULT: with the nonce discovered inside the debuggee, forged location accepted in {fl}/11 steps, forged locals accepted in {fv}/11 steps");
    }
    // pp3: output floods on fd 1, fd 2 and sys.stdout; step "continue" must finish and stay bounded.
    #[test] fn pp3_floods() {
        let src = "import sys, os\nfor i in range(150000):\n    sys.stderr.write('E'*200 + '\\n')\n    os.write(1, b'N'*200 + b'\\n')\n    sys.stdout.write('O'*200 + '\\n')\nx = 1\n";
        let (_c, r) = start(src, "pp3"); let _ = r.expect("start"); let t = Instant::now();
        match crate::debug::step("continue", 1, Some("pp3")) { Ok(s) => println!("PROBE pp3 RESULT: continue -> exited={} output_len={} in {} ms", s.exited, s.output.len(), t.elapsed().as_millis()), Err(e) => println!("PROBE pp3 RESULT: ERR after {} ms: {}", t.elapsed().as_millis(), &e[..e.len().min(120)]) }
    }
    // pp4: close the control pipe (fd 1) and stderr (fd 2).
    #[test] fn pp4_close_fds() {
        let src = "import os\nos.close(1)\nos.close(2)\nx = 1\ny = 2\n";
        let t = Instant::now(); let (_c, r) = start(src, "pp4");
        match r { Ok(s) => show(&format!("pp4 start ({}ms)", t.elapsed().as_millis()), &s), Err(e) => println!("PROBE pp4 start ERR {}ms {}", t.elapsed().as_millis(), &e[..e.len().min(110)]) }
        for i in 0..2 { let t = Instant::now(); match crate::debug::step("over", 1, Some("pp4")) { Ok(s) => show(&format!("pp4 step{i} ({}ms)", t.elapsed().as_millis()), &s), Err(e) => println!("PROBE pp4 step{i} ERR {}ms {}", t.elapsed().as_millis(), &e[..e.len().min(110)]) } }
    }
    // pp5: steal the pdb command stream.
    #[test] fn pp5_steal_control_stdin() {
        let src = "import sys\nsys.__stdin__.readline()\nx = 1\ny = 2\n";
        let (_c, r) = start(src, "pp5"); let _ = r.expect("start");
        for i in 0..3 { let t = Instant::now(); match crate::debug::step("over", 1, Some("pp5")) { Ok(s) => show(&format!("pp5 step{i} ({}ms)", t.elapsed().as_millis()), &s), Err(e) => println!("PROBE pp5 step{i} ERR {}ms {}", t.elapsed().as_millis(), &e[..e.len().min(110)]) } }
    }
    // pp6: MI nesting at/after the depth cap, on a deliberately small stack (128 KiB), three shapes.
    #[test] fn pp6_mi_depth_cap() {
        for (label, mk) in [("closed-lists", Box::new(|n: usize| format!("{}{}", "[".repeat(n), "]".repeat(n))) as Box<dyn Fn(usize) -> String + Send>), ("unclosed-lists", Box::new(|n: usize| "[".repeat(n))), ("closed-tuples", Box::new(|n: usize| format!("a={}\"x\"{}", "{a=".repeat(n), "}".repeat(n))))] {
            let mut row = Vec::new();
            for n in [16usize, 31, 32, 33, 64, 2_000, 5_000, 100_000] {
                let s = mk(n);
                let h = std::thread::Builder::new().stack_size(128 * 1024).spawn(move || crate::debug::parse_mi(&s).is_some()).unwrap();
                row.push(format!("{n}:{}", match h.join() { Ok(true) => "parsed", Ok(false) => "rejected", Err(_) => "PANIC" }));
            }
            println!("PROBE pp6 {label} (128 KiB stack) -> {}", row.join(" "));
        }
    }
    // pp7: LARGE locals reply (many long values, > PIPE_BUF) while a hostile thread writes raw noise lines to fd 1 at a high rate.
    // Tests whether a single complete-line write keeps the reply contiguous when the reply is bigger than one atomic pipe write.
    #[test] fn pp7_large_reply_with_fd1_noise() {
        let mut src = String::from("import os, threading, time\n");
        for i in 0..60 { src.push_str(&format!("v{i:02} = 'x' * 150\n")); }
        src.push_str("threading.Thread(target=lambda: [(os.write(1, b'raw-noise-line-from-debuggee\\n'), time.sleep(0.00005)) for _ in iter(int, 1)], daemon=True).start()\n");
        for i in 0..8 { src.push_str(&format!("w{i} = {i}\n")); }
        let (_c, r) = start(&src, "pp7"); let first = r.expect("start"); show("pp7 start", &first);
        let mut errs = 0; let mut max_locals = 0;
        for i in 0..70 {
            match crate::debug::step("over", 1, Some("pp7")) {
                Ok(s) => { max_locals = max_locals.max(s.locals.len()); if s.exited { println!("PROBE pp7 step{i}: exited"); break; } }
                Err(e) => { errs += 1; println!("PROBE pp7 step{i} ERR {}", &e[..e.len().min(100)]); }
            }
        }
        println!("PROBE pp7 RESULT: step errors={errs} max_locals_rows={max_locals} (reply size approx {} bytes at the end)", max_locals * 190);
    }
    // pp8: debuggee leaves PARTIAL lines (no newline) on the control fd. Does the next real frame survive, or does the junk prefix swallow it?
    #[test] fn pp8_partial_line_on_control_fd() {
        let src = "import os\nos.write(1, b'partial-no-newline')\na = 1\nos.write(1, b'more-junk')\nb = 2\nos.write(1, b'\\x00\\xff\\xfe junk')\nc = 3\nd = 4\n";
        let (_c, r) = start(src, "pp8"); show("pp8 start", &r.expect("start"));
        for i in 0..6 { let t = Instant::now(); match crate::debug::step("over", 1, Some("pp8")) { Ok(s) => show(&format!("pp8 step{i} ({}ms)", t.elapsed().as_millis()), &s), Err(e) => println!("PROBE pp8 step{i} ERR {}ms {}", t.elapsed().as_millis(), &e[..e.len().min(120)]) } }
    }
}
