# Audit fixes and adjudication ledger — 2026-12-02

**Historical record, not the current work queue.** The implementation states,
dependency versions, test counts and unexecuted proof branches below describe
the December 2 repair and its explicitly dated follow-ups. They are not a fresh
audit of today's source. Use the [audit index](docs/AUDITS.md) for later repairs,
the [uncertainty handoff](docs/ASSESSMENT-2027-01-01-UNCERTAINTY.md) for this
repair wave, and [SECURITY.md](docs/SECURITY.md) for current disclosures.
The Vietnamese twin retains all 95 original IDs and planning estimates.

**December 6 verification:** [PF04 and PF06–08](docs/PF04-PF06-08-VERIFICATION-2026-12-06.md)
are repaired and locally verified, with native consent, exit-helper, failed
retirement, producer/consumer and deadline evidence. The historical row states
below remain at their dated snapshot; hosted/minimum-toolchain and GUI event
proof are qualified separately in the new record.

**December 3 follow-up:** [local PR review adjudication](docs/PR1-REVIEW-ADJUDICATION-2026-12-03.md) records scoped repairs for PF01/PF02/PF05/PF09, two CI failure repairs and the remaining five runtime PFs. The December 2 receipts, artifact and row states below are historical at 8229aee; the follow-up supplies current status without claiming universal closure.

Branch: `auditfix/2026-12-02`
Audited base: `ad564ead98f01d672d030f66b01ded327d744a75`
Version retained: `0.3.61-alpha` / `v0.3.61a-alpha` (unreleased audit wave).

The 63 original fix entries have implementation changes and scoped regression/build evidence. This is not 95 closed findings: the register also contains 2 hardening items, 29 verification branches and 1 maintenance item. Historical, unreproduced and conditional claims retain their qualifications. The portable [95-entry register](docs/audit-remediation-register-2026-12-02.json) preserves every original tagged action and its fix/verification vector; acceptance criteria are not assertions that all proofs were executed.

The [post-fix audit](docs/POST-FIX-AUDIT-2026-12-02.md) adds nine residual observations (six P2, three P3), with confidence, evidence limits and estimated fixes. It supersedes the earlier local completion assessment. The [unsigned evidence summary](docs/audit-evidence-2026-12-02.json) distinguishes completed local checks from publication-only follow-ups and unexecuted hosted/platform work. [Bản tiếng Việt](AUDIT-FIXES.vi.md).

Implementation, checks and the owned debug artifact were prepared in an isolated clone. The full original audit and raw local receipts remain in the operator's private workspace; this publication includes portable summaries and diagnostic reproducers. No release asset, signing result, actual judge submission or independent reproducibility claim accompanies this code review.

## Implementation waves

1. **Shared contracts.** Every case ingress validates rows/IDs/options, preserves empty stdin and 40-case capacity, and reports failed persistence. Auth/profile migration preserves bounded legacy lock/password data before projection and removes recovery only after durable replacement. Malformed secure JSON preserves a valid fallback; the empty-string credential edge remains open as PF01. Init failures can retry; all token timing is numeric/bounded. Browser SSE enforces complete wire-byte line/frame budgets, cancels owned readers and suppresses late callbacks; legacy verdict uses the same bounded transport.
2. **Frontend state and data.** Captured route/view/session ownership guards tmath and legacy/WIP identity handoffs, Google, lock/decrypt/encrypt, submissions, runs and debug starts/steps. Pending Stop has a request ID before its first await and failure remains retryable. Draft revision recovery and named-draft failure status survive remount; size contracts agree. Sketch stores validated image bytes with elements. Lazy sketch/AGE mounts and background indexing cannot take over a replacement view. Numeric ID/result filters, paging and scope aliases agree across submission paths. Text sinks and HTML interpolation escape exactly once.
3. **Graph work.** Iterative traversal replaces recursive bipartite DFS. Parsing/generation/reconciliation use bounded work:1,000 vertices,5,000 edges,512 KiB input. Equal endpoints consistently mean the existing isolated-vertex sentinel. Statistics use the rendered parsed model; invalid updates preserve the prior graph. Logical stroke width is restored and internal identity is distinct from reversible user labels, including dormant paths.
4. **Native ownership and protocols.** Cancellation belongs to a request across teardown/compile/handshake/publication; old Stop cannot cancel a newer owner. Atomic same-directory synced encrypted publication and serialized deletion preserve prior data. Captures/compilers enter owned Windows Jobs before resume, with bounded termination/reaping. Probe fallback, missingcwd errors, UTF-8 tail, PDB JSON and marked-protocol failures, batch errors, Go argv and MI terminal exit handling are repaired. Windows API availability no longer depends on unrelated optional behavior features. Canonical API scope and bounded DNS worker ownership are enforced. Page-load Started/window Destroyed cancel stream owners; actual reload measurement remains open.
5. **Infrastructure and disclosures.** Worker caps/previews are byte-accurate and truncation is visible. Probes exclusively own UUID harness files. Seven version locations and real escaping output are tested. Node/Rust floors, current architecture/storage/network disclosures, historical claims and EN/VI docs are reconciled. CI adds focused gates, an independent Windows feature matrix and Linux build-only coverage. Manual build evidence and optional immutable-pinned OIDC provenance are staged with scoped permissions; no hosted run or publisher signature is claimed.
6. **Dependencies and final completeness review.** Fresh npm access exposed a critical cross-spawn match plus the low KaTeX chain. The repaired minimal npm graph passes a clean private install and real Mermaid compatibility smoke. RustSec matches were patched within compatible ranges. Requirement-by-requirement rereads also completed malformed PDB replies, dormant login crypto ownership, named-draft acknowledgement, contest numeric-ID filtering, session-owned debug completions and bounded credential-free stream failure diagnostics before the last validation pass.

## Verification receipt

| Check | Observed result | Retained evidence |
|---|---|---|
| TypeScript; i18n; seven-file versions | pass | `gate-typecheck.log`, `gate-i18n.log`, `gate-versions.log` |
| Markdown / session / shared / frontend / graph / infra |28 /29 /21 /39 /11 /9 passing cases in the big-fix battery; publication follow-up records infrastructure separately | corresponding `gate-*.log` |
| Semantic security markup | pass | `gate-markup.log` |
| Vite final rebuild + supported asset closure | pass;107 files/238 refs; live refs resolve | `gate-vite.log`, `gate-closure.log` |
| Statement / boot / tools browser suites | all pass after final source changes; offline fixtures/system Chrome | `frontend-gates.json`, browser logs |
| Actual Mermaid math + conversion | pass; root/Mermaid/browser KaTeX 0.19.1; zero errors/external requests | `gate-mermaid.log` |
| Fresh private npm ci + installed dependency graph | pass;286 packages; no shared junction writes | lockfile, npm receipts, Mermaid resolver assertion |
| npm advisory: production AND full |0 at every severity in both completed responses | `npm-audit-production.json`, `npm-audit-full.json` |
| RustSec exact Cargo.lock |0 vulnerability matches;6 separately retained notices; yanked checks disabled | `rust-audit-status.json`, raw report, per-target trees |
| Windows clippy --all-targets -D warnings | pass | `cargo-clippy.log` |
| Windows no-default +4 individual features | all5 pass | `native-gates.json`, `cargo-feature-*.log` |
| Fresh native test compilation | pass | `cargo-test-build.log` |
| Exact copied final native test executable |68 passed, 0 failed, 3 ignored in aggregate | `native-unit-final.json/log` |
| Real GDB / expanded real Python PDB |1/1 each; nonzero exit7, ownership release, quotes/Unicode locals | `native-gdb-final.json`, `native-pdb-final.json` |
| Native debug executable after final Vite | pass; Windows x86_64/default features/tmath | `cargo-debug-build.log`, artifact receipt |
| Genuine app artifact checksum + modified-copy control | digest matches original; modified copy differs; control removed | `native-debug-artifact-receipt.json` |
| Whitespace | git diff --check passed | final verification receipt |

The evidence filenames above identify private local receipts; they are not links to published raw logs. The versioned ignore rule excludes `/.audit-fix-evidence/` from fresh clones too. Public readers can inspect the [sanitized summary](docs/audit-evidence-2026-12-02.json), execute the committed gates, and compare hosted CI results for the published commit. These summaries are operator-reported and unsigned. The earlier failed MIC fixture ran under default sandbox restrictions; the final strict fixture passes under the approved Windows execution context with LOW RID 4096, writable LOW corner and denied Medium write. The exact earlier host restriction is not established, and no production ACL/assertion was weakened. Real tool versions: Node 24.14.0/npm 11.9.0, Rust/Cargo 1.100.0, GDB 14.2, g++ 13.2.0, Python 3.14.3. Actual minimum-version and Unix execution are not inferred from these local results.

## Owned test artifact

Private local Windows x86_64/default-feature/tmath debug build (binary excluded from publication).
Bytes: `26559488`
SHA256: `4AC198FB15752052F0217F82EDE225762D04F662CA3EE0C67775438187A11202`
File/ProductVersion: `0.3.61-alpha`. This is an unsigned local **debug** artifact, not a release asset or independently reproduced publisher build. It was staged immediately from the final Cargo artifact; the canonical executable was not replaced.

## Tagged 95-entry ledger

`implemented / scoped-pass` means code plus the focused evidence above, not exhaustive satisfaction of every original proof criterion. Source-extracted fixtures do not stand in for full WebView/IPC operation. Difficulty and effort remain the original planning estimates, not invented measured labor.

| ID | Kind | Severity | Difficulty / effort | Fix vector | Implementation / adjudication | Obligation |
|---|---|---|---|---|---|---|
| FX-A01 | fix | high | medium / 8–16h | `job-owned-cancellation` | implemented / scoped-pass; PF04 consent cancellation open | GDB startup cancellation ownership |
| FX-A02a | fix | medium | medium / 4–8h | `atomic-publication` | implemented / scoped-pass | Atomic DPAPI blob publication |
| FX-A02b | fix | low | low / 2–4h | `linearized-store-operations` | implemented / scoped-pass | Delete and put concurrency |
| FX-A03 | fix | medium | low / 2–4h | `candidate-fallback` | implemented / scoped-pass | Alternate executable candidate fallback |
| FX-A04 | fix | low | low / 1–2h | `spawn-error-contract` | implemented / scoped-pass | Missing session directory error |
| FX-A12 | fix | high | medium / 8–16h | `framed-PDB-JSON` | implemented / scoped-pass; PF03 protocol and PF07 budget open | PDB locals JSON protocol |
| FX-A13 | fix | low | low / 2–4h | `UTF8-boundaries` | implemented / scoped-pass | GDB trailing Unicode output |
| FX-A14a | fix | medium | low / 2–4h | `PDB-error-propagation` | implemented / scoped-pass | Python batch error propagation |
| FX-A14b | fix | medium | medium / 4–8h | `pending-start-cancellation` | implemented / scoped-pass | Python early Stop ownership |
| FX-A22 | fix | medium | medium / 6–12h | `cancellable-start-contract` | implemented / scoped-pass; PF04 consent and PF05 step owner open | Backend contract for cancellable pending debug |
| FX-A26a | fix | medium | low / 3–6h | `portable-return-contract` | implemented; Windows checks pass; Unix build unexecuted | Non-Windows kill result type |
| FX-A26b | fix | medium | medium / 6–12h | `feature-cfg-coherence` | implemented / scoped-pass | Windows feature dependency coherence |
| FX-A27a | fix | low | low / 2–4h | `canonical-path-scope` | implemented / scoped-pass | Canonical API path boundary |
| FX-A27b | fix | low | medium / 4–8h | `explicit-IPv6-prefix-policy` | implemented / scoped-pass | IPv6 classifier adjudication |
| FX-A27c | fix | low | medium / 6–12h | `whole-operation-DNS-deadline` | implemented / scoped-pass; PF08 late cache publication open | DNS deadline and worker ownership |
| FX-A32a | fix | medium | high / 16–32h | `owned-handle-termination` | implemented / scoped-pass; PF06 exit cleanup follow-up open | Bounded process termination and reaping |
| FX-A32b | fix | low | medium / 4–8h | `hermetic-process-tests` | implemented / scoped-pass | Hermetic native process tests |
| OB-native-go-flags | verification | unrated | low / 2–4h | `Go-CLI-fixture` | argv corrected/unit pass; real Go unavailable | Adjudicate Go debug argument order |
| OB-native-gdb-exit | verification | unrated | medium / 3–6h | `MI-terminal-records` | functionally fixed; real GDB exit7+owner release pass | Adjudicate nonzero GDB exits |
| OB-native-drop | verification | unrated | medium / 4–8h | `teardown-fault-injection` | mitigation implemented; historical leak reproduction open | Adjudicate debugger directory cleanup ordering |
| OB-native-sandbox-negative | verification | unrated | medium / 6–12h | `MIC-negative-integration` | strict behavior pass in approved context; native SACL readback open | Verify LOW-child versus Medium-target enforcement |
| OB-native-test-host | verification | unrated | medium / 4–8h | `host-process-control-diagnostics` | current suite passes; original host cause unresolved | Adjudicate failed or stalled native gates |
| OB-native-integration | verification | unrated | high / 12–24h | `native-contract-integration` | real GDB/PDB pass; Tauri/WebView and race matrix open | Verify real native end-to-end contracts |
| FX-A05a | fix | low | low / 1–2h | `localization-contract` | implemented / scoped-pass | Remove double escaping in localized HTML |
| FX-A05b | fix | low | low / 2–4h | `text-sink-contract` | implemented / scoped-pass | Use raw translations for text sinks |
| FX-A06 | fix | high | high / 8–16h | `session-generation` | implemented / scoped-pass | Bind identity and profile commits to one session |
| FX-A07 | fix | medium | medium / 4–8h | `draft-versioning` | implemented / scoped-pass | Restore failed-save recovery before persisted drafts |
| FX-A08 | fix | medium | high / 8–16h | `scene-persistence` | implemented / scoped-pass; PF02 overflow recovery open | Persist sketch image files with scene elements |
| FX-A09 | fix | medium | high / 8–16h | `route-lifecycle` | implemented / scoped-pass | Make route dispatch and disposers generation-owned |
| FX-A10a | fix | medium | low / 2–3h | `capacity-accounting` | implemented / scoped-pass | Count imported cases exactly once |
| FX-A10b | fix | low | low / 1–2h | `import-schema` | implemented / scoped-pass | Preserve valid empty standard input |
| FX-A11 | fix | medium | high / 8–16h | `migration-ordering` | implemented / scoped-pass; PF01 empty-token recovery open | Migrate bounded legacy profiles before sanitizing |
| FX-A15 | fix | medium | medium / 4–6h | `persistence-schema` | implemented / scoped-pass | Align draft save and load size contracts |
| FX-A16a | fix | medium | medium / 3–5h | `async-mount-ownership` | implemented / scoped-pass | Cancel stale lazy sketch mounts |
| FX-A16b | fix | medium | medium / 3–6h | `async-mount-ownership` | implemented / scoped-pass | Guard late AGE imports and scheduled pushes |
| FX-A17 | fix | medium | medium / 3–5h | `background-view-ownership` | implemented / scoped-pass | Keep background indexing out of active solve views |
| FX-A18 | fix | medium | medium / 5–8h | `submit-context` | implemented / scoped-pass | Keep late legacy submissions in their original context |
| FX-A19 | fix | medium | high / 8–12h | `run-lifecycle` | implemented / scoped-pass | Retain run ownership while legacy CPH changes problems |
| FX-A20a | fix | low | low / 1–2h | `filter-semantics` | implemented / scoped-pass | Separate submission ID search from problem-text filtering |
| FX-A20b | fix | low | low / 1–2h | `pagination-contract` | implemented / scoped-pass | Pass correct totals to the contest submissions pager |
| FX-A20c | fix | low | low / 1–2h | `scope-normalization` | implemented / scoped-pass | Canonicalize the public-practice scope alias |
| FX-A21a | fix | low | medium / 3–5h | `shortcut-routing` | implemented / scoped-pass | Assign F11 to one active command owner |
| FX-A21b | fix | low | medium / 3–5h | `focus-scoped-shortcuts` | implemented / scoped-pass | Scope AGE undo to the active graph |
| FX-A23a | fix | medium | medium / 4–8h | `storage-validation` | implemented / scoped-pass | Validate and cap stored cases at the shared loader |
| FX-A23b | fix | medium | low / 2–4h | `attribute-sinks` | implemented / scoped-pass | Remove raw stored values from legacy HTML attributes |
| FX-A33a | fix | medium | medium / 6–10h | `algorithm-budgets` | implemented / scoped-pass | Bound graph work and remove recursive DFS dependence |
| FX-A33b | fix | low | medium / 3–5h | `graph-input-semantics` | implemented / scoped-pass | Define self-loops independently of declaration order |
| FX-A33c | fix | low | low / 2–4h | `single-model-statistics` | implemented / scoped-pass | Derive graph statistics from the parsed model |
| FX-A33d | fix | low | medium / 3–5h | `parse-error-propagation` | implemented / scoped-pass | Surface parse failure without clearing the graph |
| FX-A34a | fix | low | low / 1–3h | `renderer-transform` | implemented / scoped-pass | Restore renderer stroke width from a stable value |
| FX-A34b | fix | low | medium / 4–6h | `generator-budgets` | implemented / scoped-pass | Validate generator size before allocating candidate pairs |
| FX-A34c | fix | low | medium / 4–8h | `identity-encoding` | implemented / scoped-pass | Separate internal graph identity from user labels |
| FX-A24 | fix | low | low / 1–2h | `token-timing` | implemented / scoped-pass; PF01 credential-ingress follow-up open | normalize token timing before scheduling |
| FX-A25a | fix | low | low / 1–2h | `stream-open` | implemented / scoped-pass | handle native stream-open rejection at the caller |
| FX-A25b | fix | medium | medium / 2–4h | `stream-liveness` | implemented / scoped-pass | aggregate health across all requested stream scopes |
| FX-A25c1 | fix | low | medium / 2–4h | `browser-stream-bounds` | implemented / scoped-pass | enforce browser line and complete-frame limits |
| FX-A25c2 | fix | low | low / 1–2h | `browser-stream-cleanup` | implemented / scoped-pass | cancel browser readers on every terminal path |
| FX-A25d | fix | low | medium / 3–5h | `legacy-verdict-stream` | implemented / scoped-pass | route the legacy verdict watcher through bounded transport |
| OB-A25e-OWNER | verification | medium | medium / 3–6h | `native-stream-ownership` | lifecycle fix/unit pass; heartbeat-only reload measurement open | Verify heartbeat-only stream ownership and close its lifecycle gap |
| FX-A28a | fix | low | medium / 2–4h | `worker-output-bytes` | implemented / scoped-pass; PF09 BOM preservation open | enforce worker output limits in bytes |
| FX-A28b | fix | low | low / 1–2h | `worker-truncation-marker` | implemented / scoped-pass | report truncation independently of retained length |
| OB-A28-DESCENDANTS | verification | unrated | medium / 2–4h | `worker-process-lifecycle` | UNREPRODUCED; no invented descendant-death guarantee | descendant survival after timeout remains UNREPRODUCED |
| FX-A29a | fix | low | low / 1–2h | `version-consistency-gate` | implemented / scoped-pass | make the version gate enforce all seven files |
| FX-A29b | fix | low | medium / 2–4h | `security-test-oracle` | implemented / scoped-pass | replace escaping shape assertions with output checks |
| FX-A29c | fix | low | medium / 2–4h | `advisory-ci-policy` | implemented / scoped-pass | define and enforce the advisory baseline policy |
| FX-A30a | fix | low | low / 1–3h | `build-prerequisites` | declaration/docs/CI corrected; actual1.90 execution open | correct and verify the Rust minimum |
| FX-A30b | fix | low | low / 1–3h | `node-prerequisites` | floor/capability checked; actual22.13 execution open | choose a Node floor that runs the documented gates |
| FX-A30c | fix | low | medium / 2–4h | `architecture-storage-docs` | implemented / scoped-pass | reconcile architecture and storage disclosures |
| FX-A30d | fix | low | low / 1–3h | `historical-documentation` | implemented / scoped-pass | separate historical snapshots from current instructions |
| FX-A31 | fix | low | low / 1–2h | `probe-workspace-files` | implemented / scoped-pass | prevent the probe from clobbering an existing harness |
| OB-W17-2a | verification | unrated | medium / 1–3h | `fresh-install-evidence` | repaired tree fresh install pass; original-base reproducibility unproven | verify a fresh npm installation independently |
| OB-HIST-RUNS | verification | unrated | low / 1–2h | `historical-test-evidence` | attributed historical claims retained; original logs incomplete | Separate historical execution claims from current checks |
| OB-NPM-ADVISORIES | verification | unrated | low / 1–2h | `npm-advisory-access` | current prod/full responses verified:0; dated scope only | close npm advisory-network uncertainty |
| OB-RUST-ADVISORIES | verification | unrated | medium / 2–4h | `rust-advisory-evidence` | current scan complete;2 patched;6 notices retained | establish Rust advisory status for the relevant targets |
| OB-W17-3 | verification | unrated | medium / 2–4h | `historical-secret-scan` | bounded scan retained; universal secret absence unclaimed | retain the completed scan's explicit boundaries |
| OB-W17-10a | verification | unrated | medium / 2–4h | `release-provenance` | new local artifact identified; old release provenance open | bind release identity to a provenance record |
| OB-W17-10b | verification | unrated | medium / 2–4h | `binary-import-evidence` | bounded static inventory retained; delay/dynamic imports open | scope static import-table conclusions correctly |
| OB-W17-10c | verification | unrated | medium / 2–4h | `windows-signature-status` | embedded-certificate observation only; catalog trust open | distinguish embedded signatures from catalog trust |
| OB-W17-10d | verification | unrated | high / 4–8h | `binary-network-evidence` | static/source inventory scoped; complete runtime capture open | qualify host-string and network-behavior claims |
| OB-W17-10e | verification | unrated | medium / 2–4h | `windows-reputation` | SmartScreen environment observation open | verify SmartScreen behavior as an environment observation |
| OB-W17-11 | verification | unrated | high / 8–16h | `build-reproducibility` | independent release reproducibility open | reproduce builds with a recorded environment |
| RH-RELEASE-HASH | hardening | low | low / 1–2h | `release-verification-docs` | EN/VI instructions implemented; genuine artifact/tamper control pass | provide and verify end-user hash instructions |
| RH-RELEASE-ATTESTATION | hardening | low | high / 8–16h | `publisher-attestation` | manual optional mechanism staged; hosted proof/signing open | decide and document signing and attestation posture |
| OB-W17-14 | verification | unrated | low / 1–2h | `remote-git-object` | historical remote-object fetchability open; local ancestry not substituted | verify old remote-object fetchability separately from ancestry |
| OB-C2-RENDERING | verification | unrated | medium / 3–6h | `renderer-bounds` | graph bounds pass; aggregate statement/profile renderer claim open | close renderer bounds only for inventoried entry points |
| OB-C5-CLOSURE | verification | unrated | medium / 2–4h | `asset-graph-closure` | supported static graph passes107 files/238 refs; broader graph open | qualify and strengthen asset-closure evidence |
| OB-C6-API | verification | unrated | medium / 3–6h | `live-api-contract` | dated prior contract evidence retained; new live comparison open | verify the live API contract against a dated snapshot |
| OB-C6-NETWORK | verification | unrated | high / 4–8h | `network-surface-closure` | source/controlled offline scope retained; universal traffic claim open | substantiate the disclosed network surface |
| MAINT-C8 | maintenance | unrated | medium / 3–6h | `aggregate-audit-closure` | implemented:95-ID ledger, retained receipts and explicit partial states | replace aggregate clean closure with an evidence ledger |
| FX-A22-ui | fix | medium | medium / 4–8h | `pending-debug-ui-ownership` | implemented / scoped-pass; PF04 native dialog remains open | Keep Stop available during debug preparation |
| OB-W17-1 | verification | unrated | medium / 2–4h | `historical-reference-authentication` | Git metadata retained; broader authorship/continuity unproven | Bound authorship and history-rewrite claims |
| OB-C3-TOOL | verification | unrated | low / 2–4h | `fresh-clone-tool-availability` | local-only boundary clarified; ignored helper not claimed as CI | Resolve the local-only unwrap tool coverage boundary |
| OB-ASSET-PROVENANCE | verification | unrated | medium / 4–8h | `asset-origin-records` | existing notices retained; missing historical origin/permission open | Retain third-party asset origin and permission evidence |
| OB-F5-WORKLOAD | verification | unrated | medium / 3–6h | `scope-contract-and-bounded-workload-evidence` | historical server-workload allegation unsubstantiated; no scope rewrite | Adjudicate the alleged submission-scope server workload |
| OB-A27-REACHABILITY | verification | unrated | high / 4–8h | `controlled-address-routing-evidence` | classifier tested; configured translator routing remains open | Separate IPv6 classification from translator reachability |

## Source and focused evidence map

| IDs | Main changed source / focused gate |
|---|---|
| A01/A03/A04/A12/A13/A14/A22/A32 | `src-tauri/src/cph.rs`, `debug.rs`, new `process.rs`;68-unit suite plus real debugger smokes |
| A02 | `src-tauri/src/secure.rs`; old-blob failure, concurrent put/delete and DPAPI tests |
| A26/A27/A25e | `src-tauri/Cargo.toml`, `cph.rs`, `main.rs`; feature matrix, URL/classifier/DNS/owner tests |
| A05/A06/A09/A16/A17/A18/A19/A20/A21/A22-ui | `src/tmath/app.ts`, `solve.ts`, `tools.ts`, `src/main.ts`;39 focused frontend cases and browser suites |
| A07/A08/A15 | `src/tmath/solve.ts`, `sketch.tsx`; draft recovery/named-write/image-byte tests |
| A10/A11/A23/A24 | `src/lib/cph.ts`, `auth.ts`, `profiles.ts`, `transport.ts`, `src/main.ts`;21 shared +39 frontend cases |
| A25 | `src/lib/substream.ts`, `verdict.ts`, `src/tmath/app.ts`, `src-tauri/src/main.rs`; byte caps, failure fallback, cleanup/owner tests |
| A33/A34 | `src/vendor/age/**`, `src/tmath/tools.ts`;11 independent graph cases and real tools browser suite |
| A28/A29/A30/A31 | worker output/harness/runtime/advisory/version/markup scripts;9-case big-fix infra battery, publication follow-up, semantic markup and bilingual docs |
| RH / maintenance | manual build-evidence workflow/script, EN/VI release verification docs, this 95-ID ledger and immutable original audit prefix |

## New dependency findings and remaining upstream work

**DEP-NPM-SPAWN** `[severity:critical-advisory] [difficulty:low] [effort:1–2h] [vector:compatible-lock-update]` — **fixed and verified.** The fresh production report returned GHSA-ghv9-86vm-4v8m against cross-spawn 7.0.6 in Excalidraw→cross-env. It is now7.1.2, within the parent's existing major7 range. Private fresh installation, installed-tree validation and both npm advisory queries pass. No Excalidraw downgrade or new runtime dependency was introduced. A package appearing in the production dependency graph does not, by itself, establish that arbitrary webview input could exploit its Windows batch spawning.

**DEP-NPM-MATH** `[severity:low-advisory] [difficulty:medium] [effort:2–4h] [vector:tested-existing-dependency-override]` — **fixed and verified within the tested boundary.** The Mermaid-nested KaTeX 0.16.47 was replaced with the app's existing direct0.19.1 via `overrides.katex=$katex`. The stale nested lock resolution was reconciled; unrelated npm versions/platform metadata were restored. A fresh install resolves correctly. Real system-Chrome rendering produces KaTeX/MathML and plain/math conversion skeletons without external requests or errors. The override crosses Mermaid's declared pre-1.0 minor range, so its new CI compatibility gate is retained; canvas math visual parity is not asserted.

**DEP-RUST-PATCHES** `[severity:conditional-advisories] [difficulty:low] [effort:1–3h] [vector:compatible-transitive-lock-updates]` — **fixed and compiled/tested.** RUSTSEC-2026-0594 cookie and RUSTSEC-2026-0592 url were returned by the current database. The lock now has cookie 0.18.3, url 2.5.9 and url's required form_urlencoded 1.2.3. Cargo also selected existing syn 2.0.119 instead of syn 3.0.9 for cssparser-macros 0.7.1's declared `>=2,<4` range; no new package identity was added. The updated lock passes clippy, five feature checks, tests and debug build. Cookie's Unix-fork/private-cookie condition excludes Windows; application exploitability was not established.

**DEP-RUST-GTK** `[severity:conditional-unsoundness] [difficulty:high] [effort:1–3d] [vector:coordinated-upstream-GTK-migration]` — **open.** glib 0.18.5 has RUSTSEC-2024-0429, fixed in0.20+. Tauri/Wry→gtk 0.18/WebKitGTK constrain this path to glib^0.18; adding0.20 separately would not replace the affected graph. It is absent from the inspected Windows normal/build tree and present on Linux. Resolve through a compatible upstream GTK/WebKitGTK migration with actual Linux integration testing. Do not suppress the notice, claim the affected VariantStrIter was exercised, or force incompatible GTK ABI/type versions merely to clear a scanner.

**DEP-RUST-MAINT** `[severity:maintenance-risk] [difficulty:high] [effort:1–3d] [vector:upstream-stack-upgrades]` — **open.** chrono 0.4.45, proc-macro-error 1.0.4, zbus_names 4.3.5, zvariant 5.15.1 and zvariant_derive 5.15.1 have informational unmaintained notices with no patched releases listed. None occurs in the inspected Windows tree; Linux includes the latter four. Chrono's remaining other-target/configuration path is not attributed here. The Linux single-instance dependency pins zbus 5; the standalone zvariant-family migration points to zbus 6. Keep these target-qualified maintenance obligations distinct from demonstrated application vulnerabilities while planning the upstream stack changes and platform tests.

RustSec: cargo-audit 0.22.2, 1,594-entry database checkout `8b46c1ad6c00f8bf237b4b12a64652364eb3b2e8`; final Cargo.lock SHA256 `7042774f69d98e672bc7a9bd026b17d0832c2a13f6fb642fb1fad703b7a57770`. No-yanked was deliberate and disclosed. npm queries are dated 2026-12-02; full lock SHA256 `86fabe9bb36198a25bb0dc332e0b5d8f4ee891fefcda8ca4c91f07ac58d48062`. Neither result is a perpetual safety guarantee. The npm lock digest above identifies the scanned Windows CRLF worktree. The published LF Git blob is `913387b35cd1b504087691db6b7366f7fdc8b39983066060e7dae790449a842d`; only line-ending normalization differs. The public evidence summary records both identities for that lock and the portable reproducers, whose public digests likewise identify Git-blob bytes.

## Remaining proof boundaries

- Actual Tauri IPC/WebView2 lifecycle, ready-then-heartbeat stream reload slot release, held native cancellation races and app-restart DPAPI recovery were not driven end to end. Source hooks and focused owners are tested; those observations remain separate.
- Native fault-matrix breadth remains incomplete for teardown/spawn/publication barriers; encryption/write/sync/crash injection and forced storage orders; failed-primary/all-absent/no-cwd/full-response cases; exhaustive Unicode cap boundaries; whole-fetch cache/redirect/pinning; hung-taskkill, suspended-child, reaper-capacity and hostile-PATH cases. The fixes are implemented; these broader original acceptance proofs are not claimed.
- Native SACL readback of the negative fixture's directories was not added; token RID/write outcomes pass and diagnostic labels were observed via icacls. Real Go is unavailable. Historical directory leak, prior host failures and worker-descendant survival remain unadjudicated or unreproduced as labeled.
- No actual Linux/macOS build/runtime or minimum Rust 1.90/Node 22.13 run occurred locally. Their staged CI jobs are not hosted results. The shared Windows toolchain is 1.100, not 1.90.
- No new authenticated API/spec/network campaign, historical remote-object fetch proof, publisher-signature/catalog/SmartScreen test, independent release rebuild or blanket credential-absence proof was substituted for missing historical evidence.
- Signing/OIDC workflow verification and independent build provenance remain open. Hash instructions were checked against the actual local app and a modified control; checksums do not authenticate a publisher. Public release artifacts and the canonical executable are untouched.

## Review state

The second review found nine residual observations, including reproduced defects and source-confirmed or conditional contract gaps. They are deliberately published as an open review queue in the [post-fix audit](docs/POST-FIX-AUDIT-2026-12-02.md), not represented as repaired by the big-fix tests. The five diagnostic reproductions are separate from regression gates: their successful execution confirms the documented behavior still exists.

Publication preparation repaired three additional issues: the manual workflow now initializes the runner-dependent target path at step execution, private evidence is excluded by the committed ignore rule, and contributor instructions match the current gates and text-sink contracts. The public register and evidence summary also replace private-only links and stale all-clear wording (PUB04). The big-fix source manifest and patch hashes identify a prepublication snapshot; they do not identify later documentation, reproducer or publication-infrastructure changes. Hosted CI status belongs to the published commit and must be checked independently.
