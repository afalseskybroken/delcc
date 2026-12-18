# Self-audit and repair record — December 13, 2026

*Tiếng Việt: [SELF-AUDIT-2026-12-13.vi.md](SELF-AUDIT-2026-12-13.vi.md).*

This source audit starts at `108d2c4cf2495283c91449c394236e0b61cf95bc`,
after the published 0.3.62 release receipts. The candidate advances the machine
version to `0.3.63-alpha` and the human release name to `v0.3.63a-alpha`.
The requested publication is source to `main`; a version bump does not mean
that a binary release has been published or that a running preview was replaced.

**Receipt status: local integration and exact-commit hosted CI passed; repairs published to main.** The
checks recorded below have their stated scope. They are not a clean-bill claim
for every runtime path, platform, historical report or released executable.

## Findings and repair vectors

P1 denotes likely work loss or a broken core path, P2 a broken supported
workflow or reliability issue, and P3 a narrower presentation or diagnostic
issue. Effort estimates include focused regression work. Each row describes
a confirmed source issue and its candidate repair; final exercised status is
recorded separately. Paths refer to the repository.

| ID | Severity / effort | Observed issue and repair vector |
|---|---|---|
| HW-01 | P2 / low, 1–2 h | Homework rows carried a problem code without its contest. Carry contest identity through list and history buttons, including identical codes in different contests. Scoped search uses the filtered list call. |
| HW-02 | P2 / low, 1–2 h | Homework rendered feedback panels without connecting their controls. Wire the shared toggles after each detail render, including group rows and accessible expanded state. |
| HW-03 | P2 / medium, 2–4 h | History polling could overlap slow requests, continue after an error and erase filter typing. Schedule after settlement, stop for manual retry after errors, and replace only the results card. |
| CT-01 | P1 / medium, 3–5 h | Initial countdown ignored server clock skew; expiry could survive an extension and submission could retain an old participation ID. Initialize from server time, cancel/recheck expiry, serialize polling and read current participation on submit. |
| CT-02 | P2 / low, 1–2 h | Late startup/current-contest responses could restore state after logout, teardown or a newer workspace. Check session, lifecycle and prior contest ownership after awaits. |
| LIST-01 | P2 / medium, 3–4 h | An earlier problem scan could overwrite its replacement or clear its callbacks. Give each scan a unique owner and check it before dispatch, progress and publication. Failed page walks stop dispatching. |
| LIST-02 | P2 / medium, 2–4 h | Incomplete rankings could enter cache, while fallback page two could be sliced twice into an empty result. Cache only complete sweeps, validate age/size, preserve retrieved server pages with a warning, and retain global scope. |
| SOLVE-01 | P1 / medium, 3–5 h | Draft switching could save outgoing text into the destination during Monaco disposal. Change active identity after editor replacement, switch fallback language/text together, and save editable drafts with no allowed language. Syntax-only changes preserve undo. |
| SOLVE-02 | P2 / medium, 3–5 h | Delayed Stop could outlive busy ownership and affect a successor operation; failed Stop disabled retry. Hold ownership through acknowledgment, allow retry and reject stale-session results. Refresh editor controls when Monaco becomes ready. |
| SOLVE-03 | P1 / medium, 3–5 h | Failed testcase writes were lost across navigation, and delayed file imports could replace a retired pane or pending work. Retain unsaved pools in memory, warn/retry/export, validate ownership after reading, and preserve empty expected output. |
| SHARED-01 | P2 / medium, 2–4 h | Import could rewrite an unreadable or partly recovered existing case pool. Require a complete successful read before append, avoid writes for duplicate-only import and preserve expected-output semantics. |
| SHARED-02 | P2 / medium, 2–4 h | Probe failures became cached empty tool lists; forced and initial probes could race. Propagate failures, serialize/coalesce probes and retain the last successful list. Refresh all Settings toolchain rows from one owned result. |
| STREAM-01 | P2 / medium, 3–5 h | Terminal frames and late handles could continue callbacks or retain resources. Close terminally and clean late resources. Retain verdict updates during reads, enforce stalled-request deadlines, and serialize list refreshes with hidden-page catch-up. |
| STREAM-02 | P2 / medium, 2–4 h | Integration review caught a new regression: serialization alone removed the prior 1,500 ms request-rate bound. Add one trailing timer that bounds refresh starts, retains the final pending update and is cancelled on disposal. Final checks must exercise fast settled event bursts. |
| TRANSPORT-01 | P2 / low, 1–2 h | Interrupted successful browser bodies became empty success. Reject failed successful reads, preserve known HTTP error status, cancel rejected asset bodies and release reader locks. Validate feed shape before consuming an update notice. |
| COMMUNITY-01 | P2 / medium, 3–5 h | Concurrent share/source work could publish stale state; revision zero was lost and class cells depended on row key order. Serialize mutations, validate source identity, preserve zero, render cells by column key and expose independent pagers/error recovery. |
| SETTINGS-01 | P2 / medium, 2–4 h | Late icon decoding could undo Reset/newer selection; title changes could cancel saved-icon restoration. Own selections, queue native effects and keep title-only changes compatible with boot restoration. Show settled errors and effective clamped font values. |
| LEGACY-01 | P1 / medium, 3–5 h | Delayed saves/imports could use a replacement problem's globals. Capture and flush the original owner, retain failed writes, reject stale imports and enforce durable field/row limits before save. Oversized imported cases are rejected whole. |
| LEGACY-02 | P2 / medium, 3–5 h | Older list/detail queries could repaint newer filters. Generation/session guards reject stale publication and cleanup. Submission import now retains the unused IDs from a twenty-row page and limits each click to six detail attempts. |
| LEGACY-03 | P2 / medium, 2–4 h | Results could attach to edited cases/source, and Mock Submit failure could leave an old success visible. Bind publication to revisions and ownership; show the current compile/startup error instead of stale verdicts. |
| TOOLS-01 | P1 / medium, 2–4 h | A graph range near 10^16 could loop forever when a coordinate increment rounded to itself. Use bounded tick lists. Correct pan resampling/persistence, angle refresh, calculator arity/numeric validation, XOR precedence and exponent/Ans precision. |
| TOOLS-02 | P2 / medium, 2–4 h | Hidden canvas measurement could erase drawings; reopen/visibility/observer ownership drifted. Preserve bitmap state, remeasure visible owners, scope graph display rules, dispose observers and tolerate disabled storage. Correct the third-party notices. |
| NATIVE-01 | P2 / medium, 3–5 h | PDB could report success before exit or lose final stderr without a newline. Observe status and drain for at most 500 ms; preserve nonzero and unknown exit states. Run Stop no longer cancels an unrelated debugger owner. |
| NATIVE-02 | P2 / medium, 2–4 h | Java runtime selection was platform-specific; MLE/sandbox labels could overstate enforcement/execution. Select the proper sibling runtime, probe once and base labels on actual configuration/execution. Bound UTF-8 output without discarding invalid incomplete prefixes. |
| INFRA-01 | P2 / medium, 2–4 h | Worker summaries and permissive arguments could misstate success; dist/evidence gates admitted incomplete inputs. Validate worker contracts, require an emitted startup module, scan all CSS/fallback fonts and bind evidence to a stable checkout root/commit/tree. |
| DOCS-01 | P3 / low, 1–2 h | Build/release/distributed guidance drifted on order, checksum scope, private-tool availability and output privacy. Reconcile both languages and wire the new legacy, Settings and workspace suites into CI and build guidance. |

## Regression scope and observed checks

Implementation commit `ee9cc6d65962c0da7c829db7499d48849573453e` contains the
final repairs and their CI wiring. All commands below completed with exit zero.
Native source did not change during integration; after the final scheduler and
homework-history corrections, TypeScript, frontend, workspace and application
boot checks were repeated and fresh frontend assets were embedded by a final
locked native build.

| Gate | Observed local result |
|---|---|
| Supported Node capability, TypeScript, i18n, seven-file versions | Passed; local Node 24.14.0 |
| Markdown / session integrity | 28/28 / 29/29 |
| Security markup / infrastructure | Passed / 21 tests passed |
| Shared / frontend / graph | 37/37 / 48/48 / 14/14 |
| Legacy / Settings / workspace | 9/9 / 6/6 / 14/14 |
| Five offline Vite/browser suites | Statement, Monaco, boot, tools and Mermaid all passed |
| Vite build / emitted asset closure | Passed; 107 files scanned, live references resolve and slim invariants hold |
| Production dependency advisory policy | Passed; validated npm report, zero production advisories |
| Locked native build / default tests | Passed / 90 passed, zero failed, 12 opt-in tests ignored |
| All-target Clippy, warnings denied | Passed |
| Independent Windows feature checks | No defaults, custom-protocol, fonts-enum, job-mem-cap and secure-store all passed |
| Explicit production PDB smokes | 8/8; zero ignored in this selected run |
| Explicit GDB / exit-shutdown / consent smokes | Each passed; shutdown includes idle/active GDB and PDB owners |
| Python producer regressions | 16 fixtures passed |

The opt-in native smokes ran serially from an owned copy of the exact test
executable produced by the locked default Cargo test, with absolute Python/C++
tools and bounded outer timeouts. The default ignored count is not presented
as runtime proof. The isolated LOW-token helper remains a child fixture invoked
by its parent test.

`scripts/test-audit-workspace.mjs` evaluates extracted production declarations
in system Chrome with real DOM and controlled asynchronous API responses. Its
fourteen scenarios include fast settled stream bursts, trailing final-state
delivery, failure recovery and populated homework-history navigation. It
complements the five production Vite/browser suites; it does not establish
application boot or CSP behavior on its own. Negative controls separately
confirmed that removing the refresh delay, restoring title-revision invalidation
or suppressing a Mock compile error fails the corresponding regression.

Verification initially exposed an outdated legacy extraction fixture missing its
new case-text limit; the fixture was corrected and all 48 frontend checks then
passed. No source failure was waived. Hosted CI also passed at the exact implementation commit: Windows and Linux
use Rust 1.90.0, and the frontend uses Node 22.13.0. These hosted results are
separate from the local toolchain observations above.

## Remaining proof and requested follow-ups

- The reported v0.3.62a Workspace HTTP 429 remains queued for a fresh documented
  OpenAPI snapshot and aggregate request-budget investigation. The supplied
  symptom establishes a 429 response; it does not identify its cause. STREAM-02
  is an independently identified regression in this candidate, not proof that
  the older report is resolved.
- Official-client v1.1.2 availability, artifact identity and potential feature
  parity improvements remain queued and unverified in this pass. A feature
  comparison must preserve delcc's independent-client doctrine and use the
  documented API; proprietary implementation is not part of this publication.
- In-memory recovery protects navigation within the current WebView. It does
  not make storage writes durable across process termination or a system crash.
- The original long Monaco video has not been replayed in this pass. Controlled
  geometry and edit-lifecycle regressions prove only their exercised scenarios.
- Native interactive window/icon delivery, genuinely elevated interactive
  Windows behavior, macOS and broader Unix GUI/descendant behavior need their
  own runtime evidence. Source checks do not establish them.
- Hostile code sharing the Python debugger process retains the documented
  same-process trust limitation. These framing/lifecycle repairs do not create
  isolation between that code and its debugger.
- Signing, attested provenance and independent reproducibility remain separate
  release work. This source repair record does not identify new release bytes.

## Final integration and publication receipt

The verified publisher pushed implementation commit
`ee9cc6d65962c0da7c829db7499d48849573453e` to `main` as a non-forced fast-forward
from `108d2c4cf2495283c91449c394236e0b61cf95bc`; remote readback matched.
[Hosted CI run 50204533691](https://github.com/afalseskybroken/delcc/actions/runs/50204533691)
passed all nine jobs at that exact implementation commit. Windows recorded
90 default tests and eight production PDB smokes; Linux recorded 78 default
tests and eight production PDB smokes. Producer fixtures passed sixteen on
Windows and fifteen on Linux, reflecting the Windows carriage-return boundary
case. Frontend/advisory, all six offline browser suites, and the five independent
Windows feature configurations passed. The nine-job result has no skipped or
cancelled jobs.

This audit receipt follows in a documentation commit. No release tag, binary
asset or preview promotion is part of this source publication.
