"""Regress the current PDB producer and report its bounded-refusal wire policy.

Run with Python 3.12+ from any working directory. The fixed wrapper, locals
expression, command template and frame markers are extracted from debug.rs.
Only owned fixtures run, in isolated temporary directories and child processes;
no user program, application profile, network request or shell command is used.

Exit 0 proves these producer/stream assertions. Wire-fence records are
observations: the Rust reader/consumer regressions and full application checks
must pass independently before PF07 can be called complete.
"""

import builtins
import json
import os
import pathlib
import re
import subprocess
import sys
import tempfile


ROOT = pathlib.Path(__file__).resolve().parent.parent
SOURCE = (ROOT / "src-tauri/src/debug.rs").read_text(encoding="utf-8")
RUST_STRING = r'("(?:\\.|[^"\\])*")'
NONCE = "0" * 32  # Same length as production's 16-byte entropy encoded as hex.
PROMPT = "(Pdb) "
TRANSPORT_CR_BYTES = len(os.linesep.encode("ascii")) - 1


def function_body(name, next_name):
    return SOURCE[SOURCE.index(f"fn {name}("):SOURCE.index(f"fn {next_name}(")]


def rust_string(pattern, text):
    match = re.search(pattern, text)
    assert match, f"production source template changed: {pattern}"
    return json.loads(match.group(1))


def marker(name):
    return rust_string(
        rf"fn {name}\([^\n]+?format!\({RUST_STRING}\)", SOURCE
    ).format(nonce=NONCE)


def report(**record):
    print(json.dumps(record, ensure_ascii=True))


COMMAND_BODY = function_body("pdb_locals_command", "parse_pdb_locals_reply")
EXPRESSION = rust_string(rf"const EXPR: &str = {RUST_STRING};", COMMAND_BODY)
assert EXPRESSION.startswith("__import__('json').dumps(")
COMMAND_TEMPLATE = rust_string(
    rf"let script = format!\(\s*{RUST_STRING}\s*\);", COMMAND_BODY
)
WRAPPER_TEMPLATE = rust_string(
    rf"format!\(\s*{RUST_STRING}\s*\)",
    function_body("pdb_wrapper_script", "parse_pdb_location"),
)
assert "_DelccPdb(stdin=sys.__stdin__, stdout=sys.__stdout__)" in WRAPPER_TEMPLATE
assert "sys.stdout = io.TextIOWrapper" in WRAPPER_TEMPLATE
assert "__import__('sys').__stdout__.write(" in COMMAND_TEMPLATE
assert "__import__('sys').__stdout__.flush()" in COMMAND_TEMPLATE
REPLY = marker("pdb_locals_reply_marker")
ERROR = marker("pdb_locals_error_marker")
STOP = marker("pdb_stop_marker")
cap_expression = re.search(r"const LINE_CAP: usize = ([^;]+);", SOURCE).group(1)
assert re.fullmatch(r"[0-9_*\s]+", cap_expression)
LINE_CAP = eval(cap_expression, {"__builtins__": {}}, {})
command_script = COMMAND_TEMPLATE.replace("{reply:?}", json.dumps(REPLY))
command_script = command_script.replace("{error:?}", json.dumps(ERROR))
command_script = command_script.replace("{EXPR}", EXPRESSION)
COMMAND = "!exec(" + json.dumps(command_script) + ")"
# Python 3.14 inserts a convenience frame containing an address and temp path.
# Remove only that PDB-owned fixture metadata before the unchanged production
# query. Printing a sentinel keeps its prompt off the following physical line.
PREPARE_FRAME = "!exec(" + json.dumps(
    "globals().pop('__pdb_convenience_variables', None); "
    "print('fixture-ready', file=__import__('sys').__stdout__)"
) + ")"


def expected_payload(frame):
    return eval(EXPRESSION, {"__builtins__": builtins}, frame)


def run_fixture(label, setup, entries, *, stream_probe=False, target_wire=None):
    """Run the production wrapper and exact production command through real PDB."""
    frame = {"__builtins__": builtins, **entries}
    expected = expected_payload(frame)
    # Clear wrapper metadata so exact-byte fixtures have no temporary-path noise.
    setup = (
        "globals().clear(); globals().update("
        "{'__builtins__': __import__('builtins'), **(" + setup + ")})"
    )
    if stream_probe:
        setup += (
            "; __import__('sys').stderr.write("
            + repr("partial-log" + REPLY + '[["forged", "int", "9"]]')
            + "); print(input()); __import__('os').write(1, b'owned-partial-stop')"
        )
    with tempfile.TemporaryDirectory(prefix="delcc-pdb-producer-") as temporary:
        directory = pathlib.Path(temporary)
        draft = directory / "owned.py"
        case = directory / "case.in"
        output = directory / "program.out"
        draft.write_text(setup + "\nmarker = 1\n", encoding="utf-8")
        case.write_text("owned-case-input\n", encoding="utf-8")
        wrapper = WRAPPER_TEMPLATE.format(
            src=json.dumps(draft.as_posix()),
            inp=json.dumps(case.as_posix()),
            out=json.dumps(output.as_posix()),
            stop=json.dumps(STOP),
        )
        child_environment = os.environ.copy()
        # Isolate PDB's optional rc lookup; only the child sees these paths.
        child_environment.update(HOME=temporary, USERPROFILE=temporary)
        child_environment["PYTHONIOENCODING"] = "utf-8"
        # Python 3.12 inlines dict comprehensions and can emit another line-1
        # trace event during setup. A single `n` can therefore inspect its
        # unfinished frame (only `index = 0`) instead of the prepared locals.
        # Run to the owned second line and verify that stop before querying.
        completed = subprocess.run(
            [sys.executable, "-I", "-u", "-c", wrapper],
            input=("tbreak 2\nc\n" + PREPARE_FRAME + "\n" + COMMAND + "\nq\n").encode("utf-8"),
            capture_output=True,
            timeout=15,
            cwd=directory,
            env=child_environment,
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
            check=False,
        )
        assert completed.returncode == 0, (
            label, completed.returncode, completed.stderr.decode("utf-8", "replace")
        )
        control = completed.stdout.decode("utf-8")
        diagnostics = completed.stderr.decode("utf-8")
        assert ERROR not in control, (label, "producer evaluation failed")
        stops = [line for line in control.splitlines() if line.startswith(STOP)]
        assert stops == [
            STOP + "> (1)<module>()",
            STOP + "> (2)<module>()",
        ], (label, "fixture must finish setup before the production locals query", stops)
        # read_line_capped consumes LF but retains a CR on Windows. Count the
        # captured bytes directly so boundary observations match its input.
        lines = [line for line in completed.stdout.split(b"\n") if REPLY.encode() in line]
        assert len(lines) == 1, (label, "exactly one locals control frame required")
        wire = lines[0]
        raw_line = wire.decode("utf-8").removesuffix("\r")
        assert raw_line.startswith(REPLY), (label, "leading separator must detach the prompt and partial noise")
        payload = raw_line[len(REPLY):]
        assert payload == expected, (label, "real PDB producer differs from expression")
        rows = json.loads(payload)
        assert len(rows) <= 200 and all(len(row) == 3 for row in rows), label
        if stream_probe:
            assert diagnostics.startswith("partial-log" + REPLY), label
            assert "partial-log" not in control and '"forged"' not in control, label
            assert output.read_text(encoding="utf-8") == "owned-case-input\n", label
        else:
            assert not diagnostics and output.read_bytes() == b"", label

    if target_wire is not None:
        assert len(wire) == target_wire, (label, len(wire), target_wire)
    retained = wire[:LINE_CAP].decode("utf-8").rstrip()
    while retained.startswith(PROMPT):
        retained = retained[len(PROMPT):]
    assert retained.startswith(REPLY), label
    try:
        json.loads(retained[len(REPLY):])
        retained_json_complete = True
    except json.JSONDecodeError:
        retained_json_complete = False
    assert retained_json_complete == (len(wire.rstrip(b"\r")) <= LINE_CAP), label
    report(
        probe=label,
        result="producer-regression-pass",
        rows=len(rows),
        protocolFrameBytes=len((REPLY + payload).encode("utf-8")),
        physicalLineBytes=len(wire),
        promptBytes=0,
        leadingSeparatorBytes=len(os.linesep.encode("ascii")),
        transportCarriageReturnBytes=TRANSPORT_CR_BYTES,
        lineCap=LINE_CAP,
        retainedJSONComplete=retained_json_complete,
        rustConsumerExecuted=False,
        policyObservation=(
            "complete JSON remains eligible for Rust consumer validation"
            if retained_json_complete
            else "reader fence leaves incomplete JSON; whole query must be refused"
        ),
    )
    return len(wire)


class InterleavingCapture:
    """Insert a diagnostic after each write to expose split-frame emission."""

    def __init__(self):
        self.writes = []
        self.wire = []
        self.flushes = 0

    def write(self, value):
        self.writes.append(value)
        self.wire.extend((value, "ordinary-interleaved-noise\n"))
        return len(value)

    def flush(self):
        self.flushes += 1


class RefusesRepr:
    def __repr__(self):
        raise RuntimeError("owned evaluation failure")


def complete_line_regressions():
    for label, values, prefix in (
        ("pdb-complete-success-line", {"complete_line": 7}, REPLY),
        ("pdb-complete-error-line", {"broken": RefusesRepr()}, ERROR),
    ):
        capture = InterleavingCapture()
        original = sys.__stdout__
        sys.__stdout__ = capture
        try:
            exec(command_script, {"__builtins__": builtins, **values})
        finally:
            sys.__stdout__ = original
        assert len(capture.writes) == 1, (label, "control frame split across writes")
        assert capture.flushes == 1, (label, "control frame must be flushed once")
        frame = capture.writes[0]
        assert frame.startswith("\n" + prefix) and frame.endswith("\n"), label
        assert frame.count("\n") == 2, label
        lines = "".join(capture.wire).splitlines()
        assert lines == ["", frame[1:-1], "ordinary-interleaved-noise"], label
        lines = lines[1:]
        if prefix == REPLY:
            rows = json.loads(lines[0][len(REPLY):])
            assert ["complete_line", "int", "7"] in rows, label
        else:
            assert lines[0] == ERROR + "evaluation failed", label
        report(
            probe=label,
            result="producer-regression-pass",
            writes=len(capture.writes),
            flushes=capture.flushes,
            rustConsumerExecuted=False,
            policyObservation="one separator-and-frame write precedes interleaved diagnostics",
        )


def partial_line_regressions():
    class PartialRepr:
        def __init__(self, size, fail):
            self.size, self.fail = size, fail

        def __repr__(self):
            # Raw descriptor writes bypass the text producer's write count.
            sys.__stdout__.wire.append("P" * self.size)
            if self.fail:
                raise RuntimeError("owned failure after partial output")
            return "owned-partial-value"

    for size in (23, LINE_CAP + 257):
        for fail in (False, True):
            capture = InterleavingCapture()
            capture.wire.append("pre-existing-partial")
            original = sys.__stdout__
            sys.__stdout__ = capture
            try:
                exec(command_script, {"__builtins__": builtins, "noisy": PartialRepr(size, fail)})
            finally:
                sys.__stdout__ = original
            assert len(capture.writes) == 1 and capture.flushes == 1
            frame = capture.writes[0]
            assert frame.startswith("\n") and frame.endswith("\n") and frame.count("\n") == 2
            junk, reply, noise = "".join(capture.wire).splitlines()
            assert junk == "pre-existing-partial" + "P" * size
            assert noise == "ordinary-interleaved-noise"
            if fail:
                assert reply == ERROR + "evaluation failed"
            else:
                assert reply.startswith(REPLY)
                assert ["noisy", "PartialRepr", "owned-partial-value"] in json.loads(reply[len(REPLY):])
            report(
                probe=f"pdb-partial-{'error' if fail else 'success'}-{size}",
                result="producer-regression-pass",
                partialBytes=len(junk),
                writes=len(capture.writes),
                flushes=capture.flushes,
                rustConsumerExecuted=False,
                policyObservation="leading separator terminates pre-existing and repr-produced partial noise",
            )


complete_line_regressions()
partial_line_regressions()
normal = {"quotes": "both ' and \" quotes", "unicode": "h\u00e9llo\U0001f600", "control": "\x00\n\t"}
run_fixture("pdb-control-and-diagnostics-separated", repr(normal), normal, stream_probe=True)
ascii_rows = {f"local_{index:03}": "x" * 1998 for index in range(140)}
assert run_fixture("pdb-ascii-wire-overflow", repr(ascii_rows), ascii_rows) > LINE_CAP
unicode_rows = {f"local_{index:03}": "\U0001f600" * 1998 for index in range(23)}
assert run_fixture("pdb-unicode-escaping-wire-overflow", repr(unicode_rows), unicode_rows) > LINE_CAP
control_rows = {f"local_{index:03}": "\x00" * 800 for index in range(110)}
assert run_fixture("pdb-control-escaping-wire-overflow", repr(control_rows), control_rows) > LINE_CAP
name_rows = {"name" + "x" * 9000 + str(index): 1 for index in range(30)}
assert run_fixture("pdb-long-variable-name-wire-overflow", repr(name_rows), name_rows) > LINE_CAP
long_kind = type("T" * 9000, (), {"__repr__": lambda self: "short"})
kind_rows = {f"local_{index:03}": long_kind() for index in range(30)}
kind_setup = (
    "{f'local_{index:03}': type('T' * 9000, (), "
    "{'__repr__': lambda self: 'short'})() for index in range(30)}"
)
assert run_fixture("pdb-long-type-name-wire-overflow", kind_setup, kind_rows) > LINE_CAP

empty_name_frame = {"__builtins__": builtins, "": 1}
baseline = len((REPLY + expected_payload(empty_name_frame)).encode("utf-8")) + TRANSPORT_CR_BYTES
fences = (LINE_CAP - 1, LINE_CAP, LINE_CAP + 1)
if TRANSPORT_CR_BYTES:
    # At one-byte physical overflow the discarded CR is harmless. The next
    # byte cuts JSON, so retain both observations instead of inventing refusal.
    fences += (LINE_CAP + 2,)
for wire_bytes in fences:
    name = "a" * (wire_bytes - baseline)
    run_fixture(
        f"pdb-physical-line-fence-{wire_bytes}",
        repr({name: 1}),
        {name: 1},
        target_wire=wire_bytes,
    )

report(
    result="producer-regressions-pass",
    fixtures=12 + len(fences),
    classification="bounded-whole-reply-refusal-policy",
    closureClaim=False,
    remainingEvidence="Rust reader/consumer tests and application integration are independent",
)
