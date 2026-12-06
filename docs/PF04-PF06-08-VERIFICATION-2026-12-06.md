# PF04 and PF06–08 local verification — 2026-12-06

*Tiếng Việt: [bản dịch](PF04-PF06-08-VERIFICATION-2026-12-06.vi.md).*

The PR04/PR06–08 names in the verification request refer to the PF finding IDs
in the [post-fix audit](POST-FIX-AUDIT-2026-12-02.md). The initial evidence was
obtained from an unreleased Windows working tree on top of `f341349`. Tests ran
before the subsequent implementation review. Hosted results for the published
follow-ups are recorded below; this record does not establish a release build.

## Findings and adjudication

| Finding | Local disposition | Evidence |
|---|---|---|
| PF04 | [severity:P2] [state:closed-local] [difficulty:hard] [vector:cancelable-request-owned-consent] | Candidate cancellation barriers, consent registry lock-contention regression, and a real automatically cancelled Windows prompt passed. |
| PF06 | [severity:P3] [state:closed-local] [difficulty:moderate] [vector:verified-exit-and-retirement-cleanup] | Four isolated real-engine idle/active exit-helper cases and failed-kill/disconnected-reaper directory-preservation regression passed. |
| PF07 | [severity:P3] [state:closed-local-policy] [difficulty:moderate] [vector:documented-bounded-whole-reply-refusal] | Real Python producer/stream fixtures and Rust bounded reader/parser boundaries passed; English/Vietnamese security docs now state the chosen refusal contract. |
| PF08 | [severity:P3] [state:closed-local] [difficulty:moderate] [vector:deadline-checked-cache-publication] | Shared production orchestration tested for expired literals, cache reuse, construction expiry and cache-lock expiry, plus publication helper boundary checks. |

PF04 review found that an old consent result could still persist after Stop
while waiting for the registry lock. The decision commit now checks cancellation
under that lock. Cancellation dismisses the owned Yes/No dialog via its No
command, discards its result and prevents later candidate probing. The native
smoke observes the real dialog disappearing, the old job owner settling and a
replacement owner being admitted.

PF06 now cancels CPH work before draining the static debugger slot, so an active
step releases the session lock. Its four subprocess fixtures observe exact engine
process handles, temporary directories, job admission and pending Continue. The
review also found a failed-reaper-handoff destructor deleting an unverified live
child's directory. Cleanup is now conditional on confirmed death. Failed handoff
retains the handle, directory and admission permit for the remainder of the app
process and reports the retained path. The same 64-child admission bound applies.

PF07 deliberately keeps bounded whole-reply refusal rather than silently
truncating a wire frame. The 200-row/2,000-character producer bounds do not imply
a 256 KiB JSON bound. Exact CRLF/prompt tests distinguish harmless removal of a
transport CR from loss of JSON bytes: complete frames may still parse, whereas
incomplete/malformed/oversized frames fail the query. Valid complete frames retain
the existing separately reported locals display truncation. This is not a
sandbox for hostile code executing inside the debugger process.

PF08 retains DNS validation and pinned addresses. Its cache lookup, build and
publication check the shared deadline after relevant waits; expired work cannot
warm the cache. A lexical cache-lock scope also repairs a non-Send future found
by compilation during the initial verification. The clock and build seams are
used by the same orchestration as production, without public DNS timing tests.

## Executed evidence

- Locked native suite: **83 passed, 0 failed, 6 ignored**. The separate LOW-token
  helper is exercised by its passing parent test. Other ignored tests are opt-in
  runtime smokes, executed separately below.
- Explicit production smokes: **4 passed, 0 failed**. One of these contains the
  four GDB/PDB idle/active exit-helper subprocesses. All four observed engine
  death, directory removal and job release; final measured helper times were
  approximately **13–120 ms**.
- Real Windows consent cancellation smoke: **1 passed**.
- Python producer/stream regression: **10 fixtures passed** on Python 3.14.3.
- The final failure-preservation test was rerun successfully after replacing a
  Clippy-rejected test assertion; all-target Clippy with `-D warnings` passed.
- Production Windows `cargo check --locked -j 1` and `cargo build --locked -j 1`
  passed. This is a local debug build; no released distributable is asserted.
- Infrastructure suite: **15 passed**; Markdown statement suite: **28 passed**.

The initial test attempt found two compilation defects in the unverified
patches; both were corrected before the passing suite. An initial attempted
`scripts/lint-md.mjs` command named an absent file; the actual CI Markdown suite
was then run successfully. Those failed attempts are not hidden as passing gates.

Commands for opt-in smokes are in [BUILDING.md](BUILDING.md). CI now declares the
Python producer and explicit Rust consumer smoke on Windows and Linux. Local
tool versions were Rust/Cargo 1.100.0, Node 24.14.0, Python 3.14.3, GDB 14.2 and
g++ 13.2.0. The native build used the existing `tmath` frontend distribution.

## First hosted run and CI follow-up

After publication, run `47604050982` on `1b0b248` completed all nine jobs.
Browser and five independent Windows feature checks passed. The Windows and
Linux Rust builds/unit suites passed before both jobs failed the new Python
3.12 producer fixture. Its single `n` could stop inside the inlined setup
comprehension rather than at the prepared frame. The fixture now runs to an
owned line-2 temporary breakpoint and verifies the line-1/line-2 stop sequence;
the full production-payload equality assertion is retained. It passes on local
Python 3.12.6 and 3.14.3. This was a fixture scheduling defect, not evidence of
incorrect production locals serialization.

The frontend job passed its source tests, build and closure check, then failed
the existing production advisory gate on DOMPurify 3.4.17
(`GHSA-hrxw-jjj6-2g2j`, affected versions below 3.5.0). The dependency floor and
lockfile are updated to 3.5.0. The unchanged audit policy then reported zero
production advisories. This adds no dependency and does not waive the gate.
The follow-up commit requires a complete new hosted run; consult its current
PR checks for the final disposition. The earlier receipts above remain local,
dated results and must not be mistaken for a claim that the first CI run passed.

The next full run, `47605452095` on `10c7b40`, passed frontend, browser and all
five feature jobs. Both native jobs passed builds, unit tests and both Python
producer/consumer checks, then Rust 1.90 Clippy rejected one needless borrow
in the PDB cleanup error adapter. Passing the Copy cleanup closure directly
repairs that lint without suppressing warnings or changing cleanup behavior.
Full run [47605905000](https://github.com/afalseskybroken/delcc/actions/runs/47605905000)
on `1b363be66b0e9788cac65f4ba91ee8c7337e348a` then completed **9/9 jobs
successfully**. Frontend gates, the production advisory policy, four offline
browser suites, Windows/Linux native builds and tests, Python 3.12 producer and
Rust consumer checks, blocking Clippy, and all five independent Windows feature
configurations passed. These are hosted results for that commit, in addition to
the dated local receipts above.

## Verification boundaries

- [severity:verification] [state:closed-hosted] [difficulty:moderate] [effort:1–3h]
  [vector:hosted-minimum-toolchain-parity] Full run `47605905000` establishes the
  exercised Rust 1.90 Windows/Linux and Python 3.12 checks at `1b363be`, closing
  the earlier gap between newer local toolchains and the declared CI versions.
  The two failed preceding runs remain documented above. This result covers
  the workflow's actual jobs and fixtures; macOS, GUI lifecycle delivery and
  released-artifact provenance retain their separate verification boundaries.
- [severity:verification] [state:open] [difficulty:moderate] [effort:1–2h]
  [vector:gui-exit-event-smoke] The exit subprocesses call the exact helper
  wired to Tauri `RunEvent::Exit`, but do not deliver a GUI close event. If release
  acceptance requires end-to-end event delivery, close the real app while idle
  and while Continue is outstanding and record descendant death and directory
  cleanup. Current evidence establishes the helper's behavior and source wiring,
  not that extra UI lifecycle observation.

Other historical PF findings and R3a/R3d/release-proof branches retain their own
adjudications. Closing these four locally does not close the entire audit.
