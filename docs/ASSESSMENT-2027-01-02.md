# January 2, 2027 audit adjudication

*Tiếng Việt: [ASSESSMENT-2027-01-02.vi.md](ASSESSMENT-2027-01-02.vi.md).*

The new independent audit reviewed source
8ff6de1ee01081d390460bfb716ab4a56a29a704
after the [durable uncertainty repair](ASSESSMENT-2027-01-01-UNCERTAINTY.md)
and [outgoing-document reconciliation](DOCUMENTATION-REVIEW-2027-01-02.md).
Its principal verdict is supported: the three earlier blocking repair requests
are fixed at the source and exercised fixture boundaries. The new audit does
not establish a Critical/High application vulnerability or a new blocking
application defect. It correctly identifies unsupported font-notice origin
claims and missing final public publication evidence. A separate self-review
found and repaired a stale inline status update after session replacement.

This wave corrects those claims, restores full adjacent JetBrains license text
without changing font bytes, records the verified immediate copying origins,
and keeps the unproved historical and runtime branches open. Source remains
**0.3.64-alpha, unreleased**. No new executable, tag or Release is part of this
wave. An existing installed binary does not acquire a source repair.

## Adjudication register

| ID | Decision and current scope | Severity / priority / effort |
| --- | --- | --- |
| CHECK-1 | Accept prior repair: the real disposer fixture includes and counts uncertainty unsubscription. | Medium verification reliability / P1 / Small |
| PERSIST-1 | Accept prior repair: both native context markers select a pinned native store; initial and later bridge loss cannot select browser persistence. | Low conditional privacy; Medium recovery integrity / P2 / Small |
| PERSIST-2 | Accept prior repair: mandatory public/homework preflight has an explicit native metadata backend independent of credential/source DPAPI support. | Medium compatibility / P1 / Medium |
| SEC-R3 | Preserve prior closure: credential cleanup follows captured actual session ownership across overlapping WIP profile actions. | Prior Low security / Medium lifecycle reliability / P2 / Small; no new repair |
| AWAIT-STATUS-1 | Self-review confirmed and repaired stale status painting after a persistence wait and session replacement. | Low UI reliability / P3 / Small |
| DOC-R1 | Accept and repair: append the previous wave's exact-source publication/CI receipt and link it from current navigation. | Low documentation reliability / P3 / Small |
| DOC-R2 | Accept and repair: distinguish npm-supplied font bytes from separately assembled local notice texts in both languages. | Low attribution accuracy / P2 / Small |
| ASSET-JETBRAINS | Partly closed: exact AGE copy identity and complete adjacent OFL delivery established; earlier author/transform chain remains open. | Medium provenance / P2 / Small–Medium |
| ASSET-LIBERATION | Immediate copy identity established; exact historical terms/transformation and notice mismatch remain open. | Medium provenance / P2 / Medium |
| AGE-REGEN | Accept as inherited, disclosed maintainability work; the selected-change patch is not a complete regeneration recipe. | Low–Medium traceability / P2 / Medium |

## Accepted prior repairs and additional code fix

**CHECK-1** [closed-at-source-and-fixture] [severity:Medium-verification]
[P1] [effort:Small]. The production disposer correctly acquired a subscription
cleanup dependency, but the extracted test fixture originally omitted its
binding. The repaired fixture provides a counted callback and verifies once-only
unsubscription when disposal repeats, alongside save, abort, editor disposal
and debugger Stop. Keep these assertions in the CI-wired frontend suite. A
standalone adapted diagnostic does not replace the actual gate; the earlier
full failure remains historical evidence of the integration defect.

**PERSIST-1** [closed-at-source-and-fixture]
[severity:Low-privacy/Medium-integrity] [P2] [effort:Small]. The source-bearing
contest store now recognizes both Tauri context markers before selecting its
backend and pins the selection. Initial native bridge absence and later bridge
loss reject reads and mutations without touching browser localStorage or
discarding native recovery bytes. Preserve genuine browser development,
corruption refusal and exact owner/payload identity. These controlled cases
close the reported downgrade mechanism; they do not establish installed restart
or the behavior of every platform configuration.

**PERSIST-2** [closed-at-source-and-fixture] [severity:Medium-compatibility]
[P1] [effort:Medium]. Durable public/homework preflight uses dedicated native
warning commands for bounded metadata. Windows with secure-store retains DPAPI;
other native variants deliberately use private metadata JSON with explicit
schema and filesystem protection. Credential and source-bearing recovery stores
retain their separate contracts. Keep failed-write zero-dispatch behavior,
unknown-field refusal and alternate-store preservation. Compilation and helper
tests support the repaired composition; actual installed IPC, permissions,
restart and feature switching still require the platform proof below.

**SEC-R3** [prior-closure-preserved] [severity:Low-security/Medium-lifecycle]
[P2] [effort:Small]. The [wave 6 repair](ASSESSMENT-2027-01-01-W6.md) makes
credential deletion follow the captured actual credential owner even when later
profile selection or authentication intent supersedes UI work. The reviewed
uncertainty/docs delta does not alter those production modules, and no
contradictory reproduction was established. Retain the existing controlled
session/storage regressions and visible durability feedback. This preserves a
specific local cleanup repair; it is not proof of server token revocation or
native restart behavior.

**AWAIT-STATUS-1** [repaired] [severity:Low-UI-reliability] [P3]
[effort:Small]. After an ambiguous, originally owned POST, the submit handler
awaits recovery repaint. Replacing the session during that wait let the shared
inline status helper paint an old message because it checked disposal alone.
The helper now also checks session ownership. A CI-wired regression uses the
actual submit handler, store and status helper in four public/homework and
retained/replaced-session cases. It preserves durable warning metadata and
released active state. No wrong-account POST, duplicate submission or stale
redirect was reproduced.

Implementation and regressions:
[solver](../src/tmath/solve.ts),
[uncertainty store](../src/lib/submission-uncertainty.ts),
[contest store](../src/lib/submission-intents.ts),
[native metadata backend](../src-tauri/src/submission_warnings.rs),
[frontend regression](../scripts/test-audit-frontend.mjs) and
[shared regressions](../scripts/test-audit-shared.mjs).

## Documentation and asset repairs

**DOC-R1** [repaired] [severity:Low-documentation] [P3] [effort:Small].
Append equivalent English/Vietnamese final receipts to the INTENTS,
UNCERTAINTY and DOCUMENTATION-REVIEW reports and update audit navigation.
Application commit 6a42dd39180d8281afcb3d9c89c3779f33702d34 and documentation
commit 8ff6de1ee01081d390460bfb716ab4a56a29a704 were published non-force to main;
CI 53178029936 passed all ten jobs at the latter exact source. Preserve the
earlier pending checkpoints as dated history. That completed run validates its
source, not this later wave or a hypothetical new executable.

**DOC-R2** [repaired] [severity:Low-attribution-accuracy] [P2]
[effort:Small]. Correct both third-party notice and security guides to separate
font copying from notice assembly. The five adjacent Excalidraw notice files
were added locally from separately stated texts/metadata, rather than supplied
as complete files by the verified npm archive. Their individual headers remain
unchanged, with unverified revision claims labeled as such in the inventory.
Keep the Liberation mismatch explicit. Absence of those standalone notices does
not mean the archive contains no licensing information; some source maps contain
license-related material for other families.

**ASSET-JETBRAINS** [partially-closed] [severity:Medium-provenance] [P2]
[effort:Small–Medium]. All three unchanged TTFs match AGE revision
c11b36ad704b71831a70ccea43af5f52ff9a62f5 and identify JetBrains Mono 2.211,
2020 project authors and SIL OFL 1.1. Restore the complete, unchanged
[author OFL](../public/age/OFL-JetBrainsMono.txt) from pinned author revision
bb91b14fbbf0c5295165d993983571b9e70eaca8. Its 4,399-byte text has SHA-256
b2fe5e8987594e9ffd1d2ca52a2f5d73eb8335243893c5d6254b5ad69269591d.
This closes adjacent-text delivery and immediate AGE copying. Author Regular/Bold
bytes differ, and the matching SemiBold path is absent; the earlier
distribution/transformation chain remains unresolved.

**ASSET-LIBERATION** [open] [severity:Medium-provenance] [P2]
[effort:Medium]. The unchanged WOFF2 equals pinned Excalidraw source and the
locked npm package's development/production members. Its embedded version
1.05/Ascender-2007 metadata still differs from the adjacent later
Google-2010/Red-Hat-2012 notice. Trace the exact original font and conversion to
authoritative historical terms, or review a known-origin replacement with matching
notices. Record tools, transformation inputs and hashes; test text metrics,
scene reload, export and offline loading. No substitute license, unlawful-use
conclusion or completed historical chain is asserted here.

**AGE-REGEN** [open] [severity:Low–Medium-maintainability] [P2]
[effort:Medium]. The recorded AGE patch covers selected modifications, while
the current vendored source additionally contains parser, graph-limit,
cancellation, viewport/export and lifecycle changes. Create a complete patch
series or deterministic source-generation recipe with pinned dependencies,
generated/maintained file inventory and scoped CSS arguments. Compare clean
outputs with the current source before upgrading; run graph, tools, browser and
asset-closure gates. A hash inventory improves traceability but cannot recreate
missing transformations or prove upstream behavior remained equivalent.

The [font evidence inventory](font-provenance.json) records paths, byte counts,
digests, immediate pinned origins, notice sources and explicit unresolved
chains. Its archive check used 31,234,066 bytes / 1,029 members, with SHA-512
integrity equal to the committed lock. No retrieved package code was executed.
See [third-party notices](THIRD-PARTY-NOTICES.md) and
[security disclosures](SECURITY.md). Font binaries, existing notice texts,
dependency versions and the project's licensing were not changed.

## Open proof and maintenance branches

These are separate acceptance targets, not newly demonstrated vulnerabilities.
The earlier source repairs remain closed within their exercised scope.

**PROOF-NATIVE-1** [open] [severity:verification] [P2] [effort:Medium].
Exercise installed native warning persistence through actual IPC on each claimed
platform and relevant feature selection. Use synthetic metadata to prove
save/close/reopen/read/clear, restrictive permissions, failed-write preservation,
and explicit refusal when an alternate backend holds unresolved or malformed
records. Reconcile through the original build before switching again. Record
source, OS, features and byte digests. Helper unit tests and successful compile
jobs cover different boundaries and cannot substitute for this installed
restart/feature-switch lifecycle.

**PROOF-ROUTE-1** [open] [severity:verification] [P2] [effort:Medium].
Add one composed test using the actual solver, actual owner-wide Submissions
manager and actual store: create an ambiguous public/homework attempt, navigate
to a deliberately failing history feed, acknowledge the exact inactive marker,
then remount the solver. Check session replacement, subscription disposal and
newer-attempt preservation throughout. Current layered handler/store/manager
tests establish useful component behavior, but do not establish this complete
route sequence or the installed GUI equivalent.

**PROOF-PROCESS-1** [open] [severity:durability-boundary] [P2]
[effort:Medium–Large]. In-process queues and atomic file replacement do not
provide cross-process transactional read/modify/write or power-loss guarantees.
If those guarantees become a supported requirement, introduce a native
transaction/version check and exercise conflicting operations from independent
processes with forced interruption. Preserve unresolved/corrupt bytes and
document observed durability separately from assumptions. Do not broaden the
present promise from renderer coordination to exactly-once submission delivery;
the judge's documented contract remains authoritative.

**PROOF-UPDATER-1** [open] [severity:verification] [P2] [effort:Medium].
Validate the packaged opt-in updater and installed GUI with an authorized test
artifact, including release-metadata checks, executable/version signature
validation, download/error handling,
replacement/restart behavior and retained user preferences. Keep updater-signature
verification, GitHub build provenance, Windows publisher signing and independent
rebuilds as separate results. Neither source checks nor an earlier release's
signature prove a later package installs correctly. This wave creates no update
package and changes no running executable.

**PROOF-LIVE-1** [open] [severity:compatibility-verification] [P2]
[effort:Medium]. Check current judge request budgets, 429 handling, receipt and
acknowledgement behavior against documented endpoints using an authorized,
bounded probe plan. Separate read-only requests from any consented server
mutations and record terminal outcomes truthfully. Offline fixtures do not prove
the current server's throttling or full Official-client parity. The obsolete
direct-HTTP probe remains a refusing diagnostic, not a live verifier; this wave
adds neither an endpoint nor automatic replay.

**MAINT-1** [open] [severity:maintainability] [P2] [effort:Medium].
Consider a shared strict backend resolver and a smaller owner-wide warning
manager component. Preserve both native markers, pinned browser development,
bridge-loss refusal, history-error independence and exact-attempt/session
ownership during extraction. Keep malformed/full/unavailable/conflict storage
failures distinct while localizing diagnostics. Controller size and duplicated
policy justify focused cleanup, not a claim of an exploit. Retain the current
behavioral regressions so refactoring cannot silently weaken recovery semantics.

**PROOF-BUILD-1** [open] [severity:supply-chain-verification] [P2]
[effort:Medium–Large]. A future release needs an exact source/toolchain/layout/
feature and lockfile record bound to downloaded executable/ZIP/signature bytes.
Independently rebuild that source if reproducibility is claimed; configure and
verify Windows publisher signing separately if desired. An updater signature
establishes a different property from an attestation, a hash or an independent
rebuild. Existing source CI and the earlier release receipt do not authenticate
a hypothetical 0.3.64 binary or close exact-font provenance.

## Verification and publication checkpoint

The previous wave's
[CI 53178029936](https://github.com/afalseskybroken/delcc/actions/runs/53178029936)
passed **all ten jobs** at
8ff6de1ee01081d390460bfb716ab4a56a29a704. Required Windows/Linux native tests,
PDB producer/wire, GDB, File I/O and Clippy steps actually succeeded; the five
independent feature selections passed. This is the final receipt that DOC-R1
makes reachable. It remains distinct from verification of the new patch.

For this wave, focused suites passed **54 frontend / 70 shared** tests.
The added actual-handler status regression passed on the repaired source, and
an independent baseline negative control detected the intended stale update.
Retained-session behavior remains exercised; stale-session requests and
redirects stayed suppressed. These are controlled local results, not live-judge
or installed-GUI observations.

The complete local `npm run check` passed, exit 0 in **376.24 seconds**:
70 shared, 54 frontend, 28 infrastructure, 32 legacy, 7 settings and 14 graph
checks; TypeScript/lint/configured formatting/i18n/version/Markdown/session
gates; production Vite build and asset closure (106 files / 237 references);
all seven sequential offline browser suites, including Workspace 20/20; and
both npm advisory checks with zero reported vulnerabilities. The actual source,
test, lockfile and new notice hashes remained stable during the run.

Independent paired-doc review passed; the repository-wide local link check
covered **70 Markdown documents / 650 relative links**, with no missing file
or unresolved heading-anchor candidate. Anchor matching is a local approximation.
Ten font/notice size/hash checks passed, the unchanged complete OFL is present
in built output, and existing fonts/notices/vendor source/dependencies/lockfiles
remain unchanged. Native source was not changed; a new full local Cargo battery
is not claimed.

The repairs were published non-force on main in application commit
`3044cb2e614fb3118f7b8b76a302b4f8d92ae54b` and documentation/notice commit
`5f9e48acc456839ece17d6315c49ad0416354a3d`.
[CI 53188414995](https://github.com/afalseskybroken/delcc/actions/runs/53188414995)
passed all ten jobs at the latter full SHA. The Windows/Linux native build,
tests, PDB producer/wire, hostile-I/O, GDB, File I/O and Clippy steps succeeded,
as did all five independent feature configurations. GitHub API job/step
conclusions were checked against that source. This addendum records the
completed wave. Source remains unreleased, and no new executable, tag or
Release is claimed.
