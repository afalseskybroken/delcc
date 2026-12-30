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
    fn debugger_output_distinguishes_full_and_split_unicode_at_the_cap() {
        let path = std::env::temp_dir().join(format!("delcc-debug-prefix-{}", std::process::id()));
        let text = format!("{}界", "x".repeat(OUTPUT_SNAPSHOT_CAP - 3));
        let mut file = std::fs::File::create_new(&path).unwrap();
        file.write_all(text.as_bytes()).unwrap();
        let exact = read_debug_output(&path);
        drop(file);
        std::fs::write(&path, format!("a{text}")).unwrap();
        let split = read_debug_output(&path);
        std::fs::remove_file(&path).unwrap();
        assert_eq!(exact, (text, false));
        assert!(split.1);
        assert_eq!(split.0.len(), OUTPUT_SNAPSHOT_CAP - 2);
        assert!(!split.0.contains(char::REPLACEMENT_CHARACTER));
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
