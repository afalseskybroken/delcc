# PR #1 local follow-up adjudication — 2026-12-04

*Tiếng Việt: [PR1-FOLLOWUP-ADJUDICATION-2026-12-04.vi.md](PR1-FOLLOWUP-ADJUDICATION-2026-12-04.vi.md).*

Source: local follow-up attributed to Claude Sonnet 5.5, dated 2026-12-03; it was not posted as a GitHub review. The checked starting head was `f34134903b7121528d904920dbdc75f00df64e97` on PR #1, branch `auditfix/2026-12-02`. The PR series descends from `ad564ea` through the reviewed `8229aee`; `f341349` itself is a child of `af555a7`. This local ancestry permits a fast-forward from `ad564ea`; it does not authorize a merge.

## Claim adjudication

| Claim | Disposition |
|---|---|
| The earlier base, reaper-send and “all spawns” statements were wrong | Supported with ancestry precision: receiver drop disconnects sends, and not every child spawn uses `process.rs`. |
| `f341349` is five commits above `8229aee` | Supported by the checked commit graph. |
| The diff is 15 files, +221/−51 | Rejected. Direct Git comparison reports 24 files, +560/−52 from `8229aee`; from `ad564ea` it is 78 files, +7,836/−1,572. |
| Rust 1.97/Linux and Python 3.12.3, g++ 13.3, gdb 15.1 were used | Attributed only. Those host versions and removed scratch probes have no retained execution receipts here. |
| PF01/PF02/PF05/PF09 fixes work | Supported by source and scoped tests in the [December 3 adjudication](PR1-REVIEW-ADJUDICATION-2026-12-03.md). PF05's Rust barrier and transport/frontend tests do not prove full WebView scheduling. |
| Cooldown underflow is fixed; expiry was not tested | Supported. Tests cover immediate denial and map capping, not expiry after the 2-second global or 5-second per-path intervals. |
| Linux tests had one `is_absolute()` failure and all-target Clippy had one dead-code warning | The cited Windows path and Linux `cfg(test)` warning are present at `f341349`; both are repaired below. Exact 57/1/2 counts are reviewer-attributed. |
| GDB/PDB real smokes passed twelve times each | Attributed only. Scratch receipts were deleted. The new retained PDB smoke is reported separately below. |
| 64 child permits, refusal of child 65, permit recovery, no survivors after drops | The cap/permit mechanism is source-supported; the process counts are attributed reviewer measurements. |
| `ManagedChild` drop kills only its direct child | True of the wrapper primitive. Production Unix GDB/PDB/run paths create process groups and Windows paths assign Jobs before resume; this is source evidence, not retained descendant-cleanup proof across platforms. |
| Reaper polls every 100 ms while idle | Source-confirmed P3 efficiency finding; no measured idle CPU/wakeup result. |
| PDB shared stderr accepted forged frames, affecting UI | Shared-stream mechanism is source-confirmed; runtime counts are attributed scratch results. Reported impact is limited to the caller's debug UI; no host impact was demonstrated. |
| MI recursion has no nesting cap; reported 2 MiB-stack crashes | Unbounded recursion is source-confirmed. Crash thresholds are attributed and not retained. No ordinary user-program path to extreme MI nesting was established; keep this P3 defense-in-depth. |
| R4/R5 conclusions | Prior adjudication remains controlling: Mermaid checks do not prove full Excalidraw canvas parity; the evidence workflow does not prove a successful attestation or binary signing. No dispatch/release is claimed here. |

## Repairs and tags

### PDB control stream

[severity:P2] [state:implemented-local-pass] [difficulty:hard] [effort:8–16h] [vector:separate-pdb-control-and-diagnostics]

PDB stop frames and locals replies use the child-stdout control pipe; debuggee stdout remains a write-through session file and stderr is continuously drained into a bounded diagnostic tail. Stop frames carry a per-session nonce and line/function in one frame, so stderr noise and interleaved raw locations do not become the next stop. The opt-in production regression starts and steps real Python code that floods stderr with forged stop/locals markers, checks quoted and Unicode locals, observes stdout before exit, then stops the session. Same-process Python can inspect inherited handles and wrapper state: this is stream separation, not a sandbox.

### MI nesting

[severity:P3] [state:implemented-local-pass] [difficulty:easy] [effort:1–2h] [vector:depth-bounded-mi-value-construction]

`parse_mi` rejects nesting deeper than 32 before allocating another tuple/list. Tests cover lists and tuples at and beyond the limit, plus 100,000 nested brackets on a 128 KiB stack thread. Parser-owned `MiVal` trees therefore have bounded recursive destruction too; no custom destructor or dependency is needed. This repairs the source mechanism without claiming the reviewer’s exact debug/release crash thresholds were reproduced.

### Linux tests and lint

[severity:P2] [state:implemented-local-pass] [difficulty:easy] [effort:1–2h] [vector:portable-linux-test-and-all-target-lint]

The compiler-candidate fixture no longer assumes Windows path semantics, `ManagedChild::wait` is compiled only where its Windows callsites exist, and Linux CI runs locked tests plus all-target Clippy with warnings denied. Infrastructure tests pin the Linux runner, Clippy component, layout and exact commands. A fresh hosted run is still required to establish the Ubuntu result.

## Local verification

- `npm run build` passed. Vite printed existing third-party `use client` directive warnings.
- Windows development host: `cargo build --locked -j 1` passed; `cargo test --locked -j 1` passed **71, 0 failed, 3 ignored**; `cargo clippy --locked -j 1 --all-targets -- -D warnings` passed.
- Opt-in production PDB start/locals/step/stop smoke passed **1/1** on Python 3.14.3. It exercises the production Rust start/step path, not Tauri WebView.
- Independent `--no-default-features` checks for `none`, `custom-protocol`, `fonts-enum`, `job-mem-cap`, `secure-store` passed **5/5**.
- Frontend: runtime, TypeScript, i18n, versions, Markdown **28/28**, session integrity **29/29**, security markup, infrastructure **15/15**, shared **23/23**, frontend **42**, graph **11**, and dist closure **107 files / 238 references** passed. Browser source was unchanged; the new hosted PR run remains pending.

## Open branches

| Item | Tags and remaining fix vector |
|---|---|
| PF04 consent ownership | [severity:P2] [state:open] [difficulty:hard] [effort:8–16h] [vector:cancelable-request-owned-consent]. Give the default-deny prompt an owned cancellation lifetime, prevent later probes after Stop, and prove barriers before/during/after consent plus a real Windows dialog. |
| PF06 exit cleanup | [severity:P3] [state:open] [difficulty:moderate] [effort:3–6h] [vector:explicit-bounded-exit-shutdown]. Drain idle GDB/PDB ownership on app exit, preserve unverified live-child directories, and test idle/active-step/termination-failure exits with process observations. |
| PF07 locals wire budget | [severity:P3] [state:open-policy] [difficulty:moderate] [effort:2–4h] [vector:serialized-wire-budget-policy]. Bound producer JSON by UTF-8 bytes with truthful complete-row truncation, or retain a documented and tested bounded refusal; preserve malformed/oversized consumer fences. |
| PF08 cache publication | [severity:P3] [state:open] [difficulty:moderate] [effort:3–6h] [vector:deadline-checked-cache-publication]. Check cache hits, construction and publication against the shared deadline using a controlled clock/build barrier; send timeout and address pinning remain separate controls. |
| R3a idle reaper | [severity:P3] [state:open] [difficulty:easy] [effort:1–2h] [vector:blocking-idle-retirement-receive]. Block while no child is retired, use timed retry while a child is unverified, and test retirement, idle wakeup, disconnect and eventual exit without removing bounded termination. |
| R3d crash-left secure temps | [severity:P3] [state:open] [difficulty:moderate] [effort:2–4h] [vector:conservative-secure-temp-recovery]. Define strict name/age/owner rules; reject symlinks and active writes, preserve committed blobs, and test interruption and replacement failures. |
| Process-tree cleanup proof | [severity:P3] [state:open-verification] [difficulty:moderate] [effort:3–6h] [vector:owned-tree-cleanup-validation]. Production process groups and Jobs are source-visible; the reviewer’s grandchild probe measured only `ManagedChild`. Retain Unix parent/grandchild Stop/timeout and Windows Job tests, and report tree-kill failures explicitly. |
| CI04 action runtime | [severity:P3] [state:maintenance-open] [difficulty:moderate] [effort:1–2h-per-update] [vector:reviewed-action-runtime-pins]. Review exact upstream revisions that support the hosted runner, pin reviewed SHAs in both workflows, and maintain updates without changing the project's Node minimum. |
| Provenance/signing/reproduction | [severity:P3] [state:proof-open] [difficulty:moderate] [effort:per-release] [vector:artifact-bound-provenance]. A future provenance claim needs a successful manual workflow with provenance enabled and exact artifact digest verification; this pass did not dispatch, sign, release or establish independent reproducibility. |

The complete local claim matrix is retained in the maintainer's private workspace. No merge, tag, release, binary promotion or manual evidence-workflow dispatch occurred in this adjudication.
