    use super::*;

    #[test]
    fn empty_expected_output_is_scored_and_absent_output_is_not() {
        assert_eq!(output_verdict(b"", None), "RAN");
        assert_eq!(output_verdict(b"unexpected", None), "RAN");
        assert_eq!(output_verdict(b"", Some("")), "AC");
        assert_eq!(output_verdict(b" \r\n\t\n", Some("")), "AC");
        assert_eq!(output_verdict(b"unexpected", Some("")), "WA");
        assert_eq!(output_verdict(b"", Some("answer")), "WA");
    }

    #[test]
    fn compiler_replacement_invalidates_build_cache_identity() {
        let dir = new_tmp_dir(JOB_SEQ.fetch_add(1, Ordering::SeqCst)).unwrap();
        let binary = dir.join("fixture-compiler.exe");
        fs::write(&binary, b"first").unwrap();
        let path = binary.to_string_lossy();
        let before = key_of("cpp", &path, "source", Some("c++17"));
        assert_eq!(before, key_of("cpp", &path, "source", Some("c++17")));
        fs::write(&binary, b"replacement executable; never executed").unwrap();
        assert_ne!(before, key_of("cpp", &path, "source", Some("c++17")));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn relative_legacy_approvals_require_absolute_reconfirmation_after_reload() {
        let dir = new_tmp_dir(JOB_SEQ.fetch_add(1, Ordering::SeqCst)).unwrap();
        let absolute = dir.join("fixture-tool.exe").to_string_lossy().into_owned();
        for flat in [false, true] {
            let state = CphState::default();
            state.set_persist_dir(dir.clone());
            let overrides = serde_json::json!({"cpp": "relative/compiler.exe", "python": absolute, "rust": "rustc"});
            let document = if flat { overrides } else { serde_json::json!({
                "overrides": overrides,
                "confirmed_fixed": ["relative/gdb.exe", absolute],
                "refused_fixed": ["relative/refused.exe"]
            }) };
            fs::write(dir.join("cph-overrides.json"), document.to_string()).unwrap();
            state.load_persisted_overrides();
            let loaded = lock(&state.0.allowed);
            assert_eq!(loaded.overrides.len(), 1);
            assert_eq!(loaded.overrides.get("python"), Some(&absolute));
            if !flat {
                assert_eq!(loaded.confirmed_fixed.len(), 1);
                assert!(loaded.confirmed_fixed.contains(&absolute));
                assert!(loaded.refused_fixed.contains("relative/refused.exe"));
            }
        }
        fs::remove_dir_all(dir).unwrap();
    }

    struct DebugSmokeCleanup(CphState);
    impl Drop for DebugSmokeCleanup {
        fn drop(&mut self) { let _=self.0.stop_debug(None); let _=crate::debug::stop_session(None); }
    }
    fn smoke_start(lang:&str, binary:String, source:&str, id:&str)->(DebugSmokeCleanup,crate::debug::DebugSnapshot) {
        assert!(Path::new(&binary).is_absolute(),"smoke toolchain must be explicitly selected by absolute path");
        let state=CphState::default();
        lock(&state.0.allowed).overrides.insert(lang.into(),binary.clone());
        if lang != "python" {
            // This fixture selected the compiler, not a trusted installation.
            // Approve only its exact sibling debugger in fresh test-owned state.
            let debugger=Path::new(&binary).parent().unwrap().join(if cfg!(windows) { "gdb.exe" } else { "gdb" });
            assert!(debugger.is_file(),"smoke requires sibling GDB: {}",debugger.display());
            lock(&state.0.allowed).confirmed_fixed.insert(debugger.to_string_lossy().into_owned());
        }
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
            state.0.execution.allow_fixture();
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
        state.0.execution.allow_fixture();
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
        let dir = new_tmp_dir(JOB_SEQ.fetch_add(1, Ordering::SeqCst)).unwrap();
        let old_cpp = dir.join("old-g++.exe").to_string_lossy().into_owned();
        let python = dir.join("python.exe").to_string_lossy().into_owned();
        let fixed_cpp = dir.join("fixed-g++.exe").to_string_lossy().into_owned();
        state.set_persist_dir(dir.clone());
        // old format
        std::fs::write(dir.join("cph-overrides.json"), serde_json::json!({"cpp": old_cpp}).to_string()).unwrap();
        state.load_persisted_overrides();
        assert_eq!(lock(&state.0.allowed).overrides.get("cpp"), Some(&old_cpp));
        // new format (overrides + confirmed_fixed)
        let document = serde_json::json!({"overrides": {"python": python}, "confirmed_fixed": [fixed_cpp]});
        std::fs::write(dir.join("cph-overrides.json"), document.to_string()).unwrap();
        state.load_persisted_overrides();
        {
            let allowed = lock(&state.0.allowed);
            assert_eq!(allowed.overrides.get("python"), Some(&python));
            assert!(allowed.confirmed_fixed.contains(&fixed_cpp));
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
        let binary = std::env::current_exe().unwrap().to_string_lossy().into_owned();
        lock(&inner.allowed).detected.entry("cpp".into()).or_default().insert(binary.clone());
        assert!(validate_binary(&inner, "cpp", &binary).is_ok());
        // detected for cpp, demanded for python — rejected
        assert!(validate_binary(&inner, "python", &binary).is_err());
    }

    #[test]
    fn binary_validation_accepts_registered_overrides_per_language() {
        let inner = Inner::default();
        let binary = std::env::current_exe().unwrap().to_string_lossy().into_owned();
        lock(&inner.allowed).overrides.insert("cpp".into(), binary.clone());
        assert!(validate_binary(&inner, "cpp", &binary).is_ok());
        assert!(validate_binary(&inner, "python", &binary).is_err());
    }

    #[test]
    fn run_blocking_rejects_unknown_binary_before_any_process_work() {
        let inner = Arc::new(Inner::default());
        // A real native absolute path reaches the allowlist on every OS, without
        // depending on whether a particular shell happens to be on PATH.
        let req = CphRunRequest {
            lang_key: "cpp".into(),
            binary: std::env::current_exe().unwrap().to_string_lossy().into_owned(),
            source: "int main(){}".into(),
            cases: vec![], file_io: None,
            time_limit_ms: 1000,
            memory_limit_mb: None,
            std: None,
        };
        match run_blocking(inner, req) {
            Err(e) => assert!(e.contains("not an allowed"), "{e}"),
            Ok(_) => panic!("cph_run accepted an unapproved executable"),
        }
    }

    #[test]
    fn override_registry_persists_across_a_relaunch() {
        // pass #96: the confirm dialog must only ever fire for a genuinely new/changed
        // override — which only holds if the registry survives relaunches.
        let dir = new_tmp_dir(JOB_SEQ.fetch_add(1, Ordering::SeqCst)).unwrap();
        let binary = dir.join("g++.exe").to_string_lossy().into_owned();
        let s1 = CphState::default();
        s1.set_persist_dir(dir.clone());
        lock(&s1.0.allowed).overrides.insert("cpp".into(), binary.clone());
        s1.save_persisted_overrides();

        let s2 = CphState::default();
        s2.set_persist_dir(dir.clone());
        s2.load_persisted_overrides();
        assert_eq!(lock(&s2.0.allowed).overrides.get("cpp"), Some(&binary));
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

    #[cfg(windows)]
    #[test]
    #[ignore = "set DELCC_TEST_PYTHON; run serially because this fixture sets a synthetic environment value"]
    fn restricted_run_environment_smoke() {
        const KEY: &str = "DELCC_AUDIT_ENV_SENTINEL";
        struct RestoreEnvironment(Option<std::ffi::OsString>);
        impl Drop for RestoreEnvironment {
            fn drop(&mut self) {
                if let Some(value) = &self.0 { std::env::set_var(KEY, value); }
                else { std::env::remove_var(KEY); }
            }
        }
        let _restore = RestoreEnvironment(std::env::var_os(KEY));
        std::env::set_var(KEY, "synthetic-fixture-value");
        let binary = std::env::var("DELCC_TEST_PYTHON").unwrap();
        assert!(Path::new(&binary).is_absolute());
        let state = CphState::default();
        state.0.execution.allow_fixture();
        lock(&state.0.allowed).overrides.insert("python".into(), binary.clone());
        let request = serde_json::from_value(serde_json::json!({
            "langKey": "python", "binary": binary, "timeLimitMs": 5000,
            "source": "import os\nassert 'DELCC_AUDIT_ENV_SENTINEL' not in os.environ\nassert os.environ.get('SYSTEMROOT')\nopen('result.txt', 'w').write('environment-filtered')\n",
            "fileIo": { "output": "result.txt" },
            "cases": [{ "id": "environment", "input": "", "expected": "environment-filtered" }]
        })).unwrap();
        let response = run_blocking(state.0.clone(), request).unwrap();
        assert!(response.compile_ok, "{}", response.compile_log);
        assert!(response.sandboxed);
        assert_eq!(response.results.len(), 1);
        assert_eq!(response.results[0].verdict, "AC", "{}", response.results[0].stderr);
        assert_eq!(std::env::var(KEY).unwrap(), "synthetic-fixture-value");
        state.cleanup();
    }

    #[test]
    fn source_commands_refuse_before_preparing_a_build_without_a_native_host() {
        let state = CphState::default();
        let cancel = AtomicBool::new(false);
        assert!(!confirm_override("python", "python"));
        assert_eq!(confirm_debugger("gdb", &cancel), DebuggerConsent::Unavailable);
        let request = serde_json::json!({
            "langKey": "python", "binary": "python", "source": "pass", "timeLimitMs": 500,
            "cases": [{"id": "one", "input": ""}]
        });
        let run = run_blocking(state.0.clone(), serde_json::from_value(request.clone()).unwrap());
        let compile = compile_blocking(state.0.clone(), serde_json::from_value(request).unwrap());
        for result in [run.err(), compile.err()] {
            assert!(result.unwrap().contains("native approval"));
        }
        assert!(lock(&state.0.cache).is_none());
        assert!(!state.stop());
    }
