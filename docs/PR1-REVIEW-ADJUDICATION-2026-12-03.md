# PR #1 review adjudication — 2026-12-03

*Tiếng Việt: [PR1-REVIEW-ADJUDICATION-2026-12-03.vi.md](PR1-REVIEW-ADJUDICATION-2026-12-03.vi.md).*

Source: the maintainer-supplied local review “Review PR #1, auditfix 2026-12-02.md”, attributed to Claude Sonnet 5.5, dated December 2. It was supplied as a local file, not posted on GitHub. Review file SHA256: `2ba7588fd36d7b4dc22409ab8c5b28bdaaf6b837bcc6012860e146e23f980d09`.

Reviewed source: `8229aeecb60d93b66c277ddacb43e698778702ad`, directly based on `ad564ead98f01d672d030f66b01ded327d744a75`. This follow-up retains unreleased `0.3.61-alpha`. No merge, tag, release, evidence-workflow dispatch or binary promotion accompanies it. This is a source adjudication plus the scoped checks identified below, not independent certification.

## Claim-by-claim adjudication

The dispositions below apply to the reviewed Git object. Follow-up source repairs are recorded separately; they do not retroactively invalidate confirmed findings at that object. “Supported” means the stated source mechanism or cited observation is supported, not that all platforms or interleavings have been executed.

| Review claim | Disposition and evidence |
|---|---|
| One commit; 76 files; +7,315/−1,559 | Supported against direct parent `ad564ea` by Git ancestry and diff statistics. |
| Based on `f0bb174`, with `ad564ea` subsequently ahead on main | Rejected. `ad564ea` is HEAD's sole parent. `f0bb174` contains 0.3.60-alpha, not 0.3.61-alpha. |
| Likely clean merge | Qualified: ancestry supports no intervening main divergence at inspection; a merge ref alone is not a tested merge or merge authorization. |
| Reviewer ran the listed Node 22.23.5 gates | Attributed, not independently authenticated. Our checks are separate dated receipts. The reviewer explicitly did not run Rust/Windows/CI. |
| Previous npm state was four low findings | Incomplete history: four low was an earlier state; the December 2 fresh audit also exposed critical cross-spawn before remediation. The dated original evidence remains authoritative for that phase. |
| 64 child permits, kill on drop, retirement reaper | Supported for [ManagedChild](../src-tauri/src/process.rs). Retired and active children share the same admission budget. |
| All children/spawns use that wrapper | Overbroad. CPH/probe/debug children are managed. The non-Windows external URL opener uses a detached OS-launch path; a test also directly invokes icacls. This review does not silently convert external browser launch into owned termination. |
| Windows Job independent of job-mem-cap | Supported for managed CPH/probe/debug paths: assignment precedes resume and failure refuses execution. The feature controls the memory flag, not lifecycle Job creation. |
| Startup IDs make pre-registration Stop work | Supported within the bounded cancellation registry; not a claim that PF04/PF05 were absent. IDs remain bounded to 64 entries/120 seconds. |
| Go debug argv and alternate candidate probing repaired | Supported by [cph.rs](../src-tauri/src/cph.rs) and the parent diff. Actual Go execution remains outside this review's proof. |
| Secure writes atomic, locked, capped; delete idempotent | Supported Windows mechanism in [secure.rs](../src-tauri/src/secure.rs). The mutex is process-local; atomic encrypted replacement does not authenticate historical release claims or prevent crash-left temporary ciphertext. |
| LOW/MEDIUM negative containment test has the requested shape | Supported in [restrict.rs](../src-tauri/src/restrict.rs): unrestricted control, production self-restriction, RID 4096, LOW write, MEDIUM denial. The outer test is not ignored and unfiltered Windows cargo test includes it. |
| R1: cannot bisect the large commit | Qualified. The commit is one bisectable unit; its individual concerns cannot be independently bisected inside it. Reviewability concern accepted. Follow-ups remain separate commits; the shared reviewed anchor is preserved. |
| R1: 622-line debug.rs rewrite | Wording corrected: 325 added + 297 removed lines, 622 lines of churn; the file itself had 1,953 lines. The follow-up includes another independent read of the production parser, readers, transactions, GDB/PDB startup/step/shutdown and CPH chain. No human-review claim is made. |
| R2 PF01, PF02 | Confirmed recovery defects at reviewed HEAD; repaired below. “P1” in the review's Next section is merge sequencing, not a demonstrated P1 exploit classification. Both remain classified P2. |
| R2 PF03, PF04 | Confirmed shared-PDB-stderr framing and non-cancelable consent ownership mechanisms. Remain open P2. |
| R2 PF05 | Confirmed queued-worker replacement-session mechanism. Response suppression alone was insufficient. Repaired below. |
| R2 PF06, PF07, PF08 | Supported with original limits: exit cleanup source inference; oversized bounded locals policy; late cache publication without demonstrated request-timeout/SSRF bypass. Remain open P3. |
| R2 PF09 | Confirmed leading-BOM loss in standalone worker capture/preview; repaired below. |
| 95 closureClaim:false; ten partial entries | Supported: 95 unique original IDs, all 95 nested implementation.closureClaim false, ten implementation entries with PF follow-ups. This does not mean none of the original repairs was implemented. |
| R3: reaper wakes every 100 ms while idle | Supported, P3 efficiency observation; retained open below. |
| R3: send blocks if reaper thread dies | Rejected. The thread owns the receiver; its destruction disconnects send. Capacity 64 plus 64 total permits also prevents a full retirement queue under the current invariant. Loss of cleanup after a thread panic would be a different failure claim. |
| R3: kill is direct-child; Unix has no Job | True at primitive/platform level, incomplete as an application conclusion. Production capture/debug create Unix process groups and explicitly kill those groups. No real Unix descendant-cleanup execution is inferred. |
| R3: abrupt crash can leave secure temporary files | Supported source inference. Drop cleans normal errors; abrupt termination skips it. No startup sweeper or crash reproduction was observed. P3 cleanup follow-up. |
| R4: KaTeX forced outside Mermaid's range | Supported selected lock graph: KaTeX 0.19.1 versus Mermaid 11.17.2's ^0.16.47 declaration. Compatibility override remains deliberate, not semver compatibility proof. |
| Mermaid resolution/math/conversion tested | Supported gate scope in [test-audit-mermaid.mjs](../scripts/test-audit-mermaid.mjs): actual resolution, math SVG/MathML and conversion skeletons. Not complete Excalidraw canvas visual parity. Gate remains wired in CI. |
| R5: evidence workflow manual, read-only by default, no persisted checkout credential | Supported [workflow](../.github/workflows/build-evidence.yml). Provenance is optional and defaults false; “produces attestation” is conditional, not an observed dispatch result. |
| Isolated OIDC/attestation permission job and pinned third-party action | Supported YAML structure. Job isolation/permissions do not establish that the workflow has run successfully. |
| Node/Rust pins and feature matrix | Supported declarations, but matrix belongs to [ci.yml](../.github/workflows/ci.yml), not the manual evidence workflow. Only completed observed jobs establish hosted execution. |
| Evidence writer validates clean tree, commit/tree, tracked-file hashes, successful checks | Supported tracked-source checks. It validates recorded command statuses; the workflow executes the commands. The unsigned writer is not independent attestation of arbitrary caller-supplied receipts. |
| First-party actions use tags rather than SHA | Mostly true: checkout/setup-node/upload/download use @v4; actions/attest itself is SHA-pinned. Remaining tag pinning is optional supply-chain hardening. |
| No release publishing/signing; next release must use evidence to benefit | No publishing/signing is supported. To benefit from this workflow, promote the exact built/attested artifact after verifying a successful provenance-enabled dispatch. Other valid provenance processes are possible. Nothing here signs the binary. |
| Diagnostic tools have no external/destructive calls | Supported for the inspected scripts: owned data, mocked fixture.invalid, fixed Python fixture/expression; no judge login or arbitrary user-file cleanup. The JavaScript tool's expectations now change with these fixes, as explained below. |

## Repairs and regression scope

### PF01 — preserve usable credential recovery

[severity:P2] [state:implemented-scoped-pass] [difficulty:easy] [effort:1–2h] [vector:nonempty-token-validation]

[Auth](../src/lib/auth.ts) and [profile](../src/lib/profiles.ts) validators reject blank and whitespace-only credentials without trimming usable token bytes. Malformed secure profile tokens cannot erase a usable legacy fallback. With no usable fallback, identity and lock fields survive with reauthentication required. Tests cover malformed secure auth/profile records, rejected writes and successful migration. Recovery copies disappear only after durable replacement succeeds. These source-module fixtures do not establish a full restart/DPAPI fault matrix in Tauri.

### PF02 — retain the latest rejected sketch

[severity:P2] [state:implemented-scoped-pass] [difficulty:moderate] [effort:2–4h] [vector:live-versus-durable-scene-ownership]

[Sketch](../src/tmath/sketch.tsx) retains one latest live snapshot by reference, including over-limit content, across route unmount, theme change and remount. It validates a separate durable projection and keeps Unsaved on failure; an older flush cannot acknowledge newer rejected work. Tests cover 129 images, oversized data, storage refusal, remount and valid reduction. Durable caps stay fixed. Recovery is memory-only until reduced or exported; before-unload warning is best effort and cannot survive forced process termination.

### PF05 — bind step admission to its startup owner

[severity:P2] [state:implemented-scoped-pass] [difficulty:moderate] [effort:4–8h] [vector:session-owned-step-dispatch]

The current solve UI forwards its captured startup UUID through transport and the native blocking worker. [Native admission](../src-tauri/src/debug.rs) checks that same owner while holding SESSION before either debugger acts, retaining the lock throughout the action. Missing, stale or cancelled IDs fail closed; older callers must restart through the current client. Tests cover IPC forwarding, old/new UI owners, cancellation and a deterministic worker barrier that replaces A with B before admission. Full real-WebView scheduling remains a separate proof.

### PF09 — preserve BOM bytes in worker judgment

[severity:P2] [state:implemented-scoped-pass] [difficulty:moderate] [effort:2–4h] [vector:byte-faithful-worker-decoding]

[Worker capture and preview](../scripts/worker-output.mjs) use UTF-8 decoders with ignoreBOM:true so a meaningful leading U+FEFF survives. Existing byte caps and incomplete trailing UTF-8 suppression remain unchanged. Regressions cover split BOM bytes, invalid bytes, capped prefixes and all four expected/actual BOM-presence judgment combinations. The portable fixture now verifies correct capture and comparison instead of asserting the old false acceptance/rejection. This establishes the standalone worker contract, not native CPH judgment or every WebView text path.

### CI01 — remove fresh-runner clock underflow

[severity:P2] [state:implemented-scoped-pass] [difficulty:easy] [effort:1–2h] [vector:monotonic-clock-independent-fixture]

Run 46869331797 built Windows successfully but reported 67 passing tests, one failure and three ignored tests. The cooldown-map fixture subtracted one hour from Instant, which underflowed on the fresh runner. Its eviction assertions require distinct paths, not an aged timestamp. Use the present instant and retain the cap/new-key assertions. Verify the native suite and fresh hosted Windows job; do not weaken production cooldown behavior to accommodate the fixture.

### CI02 — compile only platform-relevant helpers

[severity:P2] [state:implemented-hosted-check-pending] [difficulty:easy] [effort:1–2h] [vector:platform-scoped-warning-clean-build]

The same run's Linux build failed warnings-as-errors on ManagedChild::wait, confirm_rc_is_yes, OVERRIDE_DIALOG_FLAGS and quote_windows_arg. Their production callers are Windows-only; their pure tests still need them elsewhere. Narrow cfg(any(windows,test)) gates preserve both uses while excluding unused Linux production helpers. Keep -D warnings and locked dependencies. Windows local verification is recorded separately below; only a completed fresh Linux build can establish that hosted platform result, not this static platform analysis.

### CI03 — select the nested Cargo cache workspace

[severity:P3] [state:implemented-hosted-check-pending] [difficulty:easy] [effort:30–60min] [vector:manifest-rooted-rust-cache]

Rust setup attempted cargo metadata at the repository root, where no Cargo.toml exists, generating nonfatal cache restore/save noise. Set cache-workspaces to src-tauri -> target on all three setup-action sites. The input is verified against the exact pinned action revision. This changes cache discovery, not compiler results, warning policy or runtime behavior. Close its hosted branch when the next run discovers the nested manifest and completes the corresponding cache stage without the old root-manifest failure.

## Open actions after this wave

These are five remaining runtime PF observations plus two R3 cleanup observations. Optional compatibility/provenance maintenance stays separate; counts do not replace the original 95-obligation register.

| ID | Tags | Fix vector and closure evidence |
|---|---|---|
| PF03 | severity:P2; state:open; difficulty:hard; effort:8–16h | dedicated-debug-protocol-framing. Separate debugger control from arbitrary stderr, preserve diagnostics, and test partial lines, Unicode, fragmentation and real Python start/step. The owned diagnostic still reproduces the producer/parser mismatch. |
| PF04 | severity:P2; state:open; difficulty:hard; effort:8–16h | cancelable-request-owned-consent. Give the default-deny prompt an owned cancellation lifetime, prevent later probing after Stop, and prove barriers before/during/after consent plus a real Windows dialog. |
| PF06 | severity:P3; state:open; difficulty:moderate; effort:3–6h | explicit-bounded-exit-shutdown. Drain idle GDB/PDB ownership on app exit, preserve unverified live-child directories and test idle/active-step/termination-failure exit with actual process observations. |
| PF07 | severity:P3; state:open-policy; difficulty:moderate; effort:2–4h | serialized-wire-budget-policy. Bound producer JSON in UTF-8 bytes with truthful complete-row truncation, or retain explicitly documented/tested bounded refusal. Keep malformed/oversized consumer fences. |
| PF08 | severity:P3; state:open; difficulty:moderate; effort:3–6h | deadline-checked-cache-publication. Check literals/cache hits/construction/publication against the shared deadline, using a controlled clock/build barrier. Existing send timeout and validated address pinning remain separate controls. |

The original [post-fix audit](POST-FIX-AUDIT-2026-12-02.md) retains the complete 50–100-word PF vectors, source rationale and historical reproduction limits.

### R3a — idle reaper efficiency

[severity:P3] [state:open] [difficulty:easy] [effort:1–2h] [vector:blocking-idle-retirement-receive]

Use a blocking receive while the retirement set is empty, and timed receive/retry while children remain unverified. Preserve the shared 64-permit invariant and do not move unbounded waits into ManagedChild::drop. Add a controllable channel fixture covering first retirement, idle wakeup, disconnect and eventual child exit. Close with bounded termination behavior unchanged and proof that an idle started reaper no longer wakes periodically. This is efficiency cleanup, not evidence that the present idle loop leaks children or memory.

### R3d — secure crash temporary files

[severity:P3] [state:open] [difficulty:moderate] [effort:2–4h] [vector:conservative-secure-temp-recovery]

Define a strict filename grammar and age/owner policy before sweeping ciphertext left by abrupt termination. Check that candidates are regular files inside the secure directory and avoid deleting active publications, symlink targets or another live owner's work. Preserve committed .bin records and bounded reads. Exercise an interrupted owned writer, an active writer, an unrelated filename and a replacement failure. Close when stale artifacts can be reclaimed without compromising atomic publication; normal Drop cleanup already covers ordinary error unwinding.

### R4 / R5 — continuing compatibility and release work

[severity:P3] [state:maintenance-open] [difficulty:moderate] [effort:1–2h-per-update] [vector:verified-dependency-and-artifact-promotion]

Keep the actual Mermaid/KaTeX/converter browser gate on dependency changes. Pin remaining first-party action tags only through reviewed exact upstream revisions and maintain an update process. Before claiming release provenance, run the manual workflow with provenance enabled, verify its successful attestation and artifact digest, then promote those exact bytes. Signing and independent reproducibility remain distinct. No release dispatch, tag, forced history rewrite or guessed action digest is needed merely to adjudicate this informational review.

## Validation record

Publication checkpoint (December 3): shared 23/23; frontend 42 checks; infrastructure 13/13; current portable PF01/PF02/PF09 regressions 3/3. All 14 remaining frontend stages pass, including runtime, TypeScript, i18n, versions, Markdown, session integrity, markup, graph, asset closure, all four offline browser suites and production advisory policy. Vite was rebuilt first; closure resolves 107 files/238 references. Production npm audit reports zero at every severity.

Windows native unit execution passes 69/69 with three opt-in tests ignored in the unfiltered run. The LOW/MEDIUM negative containment test, corrected cooldown fixture and deterministic replacement-step barrier all pass. Explicit real GDB and Python PDB smokes each pass 1/1 against the copied compiled test executable, SHA256 `F2BBAB015BC0FA9F5FFC7DF029E131E60D95C0A9B03A5F99AF1738458681B7C0`. Local tools are Node 24.14.0/npm 11.20.0 and Rust 1.100.0. These tests do not establish the full Tauri/WebView scheduling or real consent-dialog matrix.

At this publication checkpoint, local Clippy, independent feature checks, the standalone debug app build and the new hosted run remain pending. The earlier run 46869331797 is explicitly failed for Windows Rust and Linux build; seven other jobs passed. The new PR checks must be read on their own head/run. No attestation dispatch, signing or release proof is inferred. Later private workspace receipts may supersede completed stages; this paragraph records publication-time status.

The JavaScript [portable tool](../tools/audit-repros-2026-12-02.mjs) now asserts fixed behavior. Historical failures require running it from a matching 8229aee checkout, not copying the old script into repaired source. The [Python tool](../tools/audit-pdb-repros-2026-12-02.py) remains a PF03/PF07 defect/policy diagnostic: exit 0 still confirms those observations. Neither kind of fixture is a substitute for full Tauri execution.


## Subsequent hosted finding — CI05

[severity:P2] [state:implemented-hosted-check-pending] [difficulty:easy] [effort:1–2h] [vector:explicit-pinned-clippy-component]

Run47004727942 passes Linux build, Windows build/tests, frontend, browser and all five feature jobs, but Windows lint fails because cargo-clippy is absent from Rust1.90.0. Add components:clippy to the regular Rust job and manual evidence job, both of which invoke it. A targeted infrastructure regression fails before repair and passes afterward, including missing-component negative controls. Existing CI already runs that suite. Application source and completed local runtime gates are unchanged; a fresh hosted run must prove the pinned lint execution.

This is an additional workflow setup repair, not a weakened warning policy. The manual workflow remains undispatched and its optional attestation/signing boundaries remain unchanged.
