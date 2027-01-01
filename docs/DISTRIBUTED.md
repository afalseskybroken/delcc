# DISTRIBUTED.md — helping delcc with compute, without it becoming a botnet

Two different activities share one rule: **everything rides normal Git PRs, and
everything runs only on a machine whose human chose to run it.** No coordinator
server, no always-on daemon, no silent background anything.

## 1. Distributed development (the normal kind)

Fork → branch → PR, same as any project:

1. Fork `afalseskybroken/delcc`, branch off `main`
   (`git checkout -b fix/<short-desc>`).
2. Keep changes scoped: one concern per PR. Run `npm run check` for the local
   frontend/build/browser/advisory battery; native changes also need
   `npm run check:native` and the relevant platform/feature checks in
   [BUILDING.md](BUILDING.md). Rustfmt and system Chrome are prerequisites even
   for the frontend umbrella.
3. Open the PR with: what you changed, why, and how you tested it. Screenshots
   for UI changes.
4. The maintainer (or any reviewer/agent they delegate to) audits the diff and
   merges. Nothing merges itself.

That's it — if your contribution is code or docs, this section is all of it.

## 2. Distributed compute (donating CPU cycles)

Use case: the maintainer wants many local runs of a job (stress-testing a
solution across machines, timing on different hardware, long batches) and
friends donate cycles. The flow is deliberately shaped like development so it
stays auditable:

```
maintainer                worker operator (you)           GitHub
    │ 1. push job branch        │                            │
    ├──────────────────────────>│ 2. git fetch + read job    │
    │                           │ 3. node scripts/delcc-worker.mjs job.json
    │                           │    (runs ON YOUR machine, YOUR toolchain)
    │                           │ 4. commit results.json ────> 5. open PR
    │                           │                            │ 6. review/audit
    │ <─────── 7. merge = result accepted ────────────────────┘
```

### The operator's side (the person donating compute)

1. `git fetch origin && git switch job/<name>` — read the job file FIRST:
   `job.json` names the source file it will compile/run. **The worker executes
   that code on your machine, unsandboxed — same as running it in a terminal
   yourself.** If you did not write the code and cannot read it, do not run the
   job. The worker runs this code with your privileges; its byte/time limits are not a sandbox.
2. Run it:
   ```
   node scripts/delcc-worker.mjs job.json --out results-<yourname>.json
   ```
   Requirements: Node 22 LTS ≥ 22.13.0 or Node ≥ 24.0.0 for the repository toolchain, and your own toolchain (`g++` on PATH for cpp jobs,
   `python` for python jobs; override with `CXX` / `PYTHON` env vars).
3. Review `results-<yourname>.json` before committing it on the job branch and
   opening a PR titled `results: <job name> — <your handle>`. The report includes
   verdicts, timings, the selected compiler/interpreter command, and previews of program output or
   compiler diagnostics. Those fields can contain local paths or data printed
   by the job.

Relative paths for the job file, its `source` value and `--out` resolve from
the directory where you invoke the worker. A job stored in a subdirectory must
name its source relative to that invocation directory, or use an absolute path.
Compiler and executed solution processes use the worker's temporary directory
as their working directory. C++ jobs compile with `-O2 -std=c++17 -static`; the
worker's toolchain label is not a compiler-version or reproducible-build record.

Omit `expected` to run a case without judging its answer. A successful unscored
run is marked `RAN` and is reported separately from accepted answers. A failed
compile or run still produces a nonzero exit, including for unscored jobs.
The only accepted comparison mode is `exact`, but it normalizes CRLF, removes
trailing whitespace from each line and removes final newlines before comparing.
It is not a byte-for-byte judge comparator.

### What the worker enforces (on your behalf, not the requester's)

- **Time limit**: each case has a wall-clock deadline capped at 60 s, within a
  120 s execution budget for the complete batch including compilation. Timeout
  cleanup is awaited before another case: an owned process group on Unix, or an
  absolute system taskkill tree attempt on Windows, with bounded cleanup grace.
  If cleanup does not confirm, remaining cases are not started. Windows can miss
  descendants whose parent has already exited; this is not process containment.
- **Input limits**: at most 64 cases; job JSON up to 16 MiB, source up to 1 MiB,
  each input up to 256 KiB and each expected output up to 1 MiB of UTF-8 bytes.
- **Output cap**: captures at most 1 MiB of raw bytes per stream, decoding the
  retained prefix once. Exact-cap output is complete; only excess bytes set
  stdoutTruncated/stderrTruncated. Final JSON previews retain up to 4,000 stdout
  bytes / 2,000 stderr bytes plus an explicit truncation marker whenever capture
  or preview clipped. A successful child with capture overflow yields OLE; an
  already failing child stays RTE. Compiler diagnostics also mark clipped previews.
  Compilation failure is CE; spawn, batch-budget or unconfirmed-cleanup failures
  during cases are RUNERR.
- **Memory**: the Node worker does not impose a job memory limit.
- **Network**: the orchestration itself uses local files and does not contact the
  judge or coordinator. The code you execute retains your network access.
- **Persistence**: finally attempts cleanup of the owned temporary directory on
  completion or an orchestration error. Crashes, surviving descendants and code's
  writes outside it are not rolled back. Review cleanup errors before another run.


### The requester's side (writing a job)

```json
{
  "problem": "example stress job",
  "language": "cpp",
  "source": "main.cpp",
  "cases": [{ "name": "1", "input": "3\n1 2 3\n", "expected": "2\n" }],
  "timeLimitMs": 1000
}
```

Commit `job.json` + `main.cpp` on a `job/<slug>` branch, push, and tell the
operators which branch to pull. When their PRs land, results accumulate on the
branch; audit them like any PR (the timings are machine-reported, not gospel —
treat cross-machine comparisons as directional).

### Anti-botnet checklist (why this stays honest)

- [x] Pull-based: workers fetch work; nobody connects into a worker machine.
- [x] Human-gated: a person types the command, every session, every machine.
- [x] Locally-capped: limits are enforced by the machine that runs the code.
- [x] Auditable: jobs and results are ordinary commits — `git log` is the ledger.
- [x] Inactive by default: nothing runs at boot, in the background, or on a schedule.

---
Tiếng Việt: [DISTRIBUTED.vi.md](DISTRIBUTED.vi.md).
