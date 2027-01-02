# January 2, 2027 release-follow-up adjudication

*Tiếng Việt: [ASSESSMENT-2027-01-02-W2.vi.md](ASSESSMENT-2027-01-02-W2.vi.md).*

The new independent audit reviewed main
`5177c8ffa07adf3b5320db9159ef17faca5658e3`, its eight-document delta from
`0cb96b32ef114187a71d04e77da36d5307744c16`, and the published
[v0.3.64a-alpha release](RELEASE-2027-01-02.md). Its acceptance of that
publication is supported. This follow-up repairs its inherited Low contest
recovery UI defect and improves local verification. No new Critical/High
vulnerability was established. Existing release receipts retain their exact
source and artifact scope.

Current source advances to **0.3.65-alpha, unreleased** under the post-release
version rule. This wave changes no published executable, release tag, font,
notice text, dependency version, network destination or license. The notice
checkout EOL policy changes as described below.

## Current dispositions

| Item | Decision | Severity / priority / effort |
| --- | --- | --- |
| AWAIT-PENDING-1 | Confirmed; repair pending-read and neighboring recovery UI lifetime guards. | Low UI reliability / P3 / Small |
| LOCAL-CLEANUP-1 | Host-context cause reproduced; unchanged original suite passes in an approved ordinary Windows child context. | Medium verification reliability / P2 / Small |
| AWAIT-STATUS-1 | Prior session-owned status repair preserved. | Low UI reliability / P3 / prior closure |
| CHECK-1, PERSIST-1, PERSIST-2, SEC-R3 | Prior source/controlled-test closures preserved; installed composition remains separate. | Prior scoped findings / no new demonstrated defect |
| DOC-R1, DOC-R2 | Prior publication-receipt and notice-attribution repairs preserved. | Low documentation accuracy / prior closure |
| ASSET-JETBRAINS | Partial: immediate copy identity and full adjacent OFL confirmed; earlier history unresolved. | Medium provenance / P2 / Medium |
| ASSET-LIBERATION | Immediate Excalidraw/npm identity confirmed; historical terms/transformation unresolved. | Medium provenance / P2 / Medium |
| AGE-REGEN | Selected patch remains insufficient for complete regeneration. | Low traceability / P2 / Medium |
| FONT-DRIFT-1 | Add manifest-scoped source/build byte and notice-delivery checks. | Low verification reliability / P3 / Small |
| FONT-EOL-1 | Peer review caught and repaired cross-platform notice checkout drift before publication. | Medium build portability / P2 / Small |
| DOC-VERIFY-1 | Add exact 0.3.64 download-verification examples in both languages. | Low contributor usability / P3 / Small |
| EXECUTION-SCOPE | Preserve disclosed execution privilege limits; no new containment claim. | Informational / conditional P2 / Large |
| Installed uncertainty, full route composition, packaged updater | Remain open verification work, not newly proved source defects. | P2 / Medium–Large |

## Repairs and verification decisions

**AWAIT-PENDING-1** [repaired] [severity:Low-UI-reliability] [P3]
[effort:Small]. A delayed rejected contest-store read could write an error to
a connected old pane after account/session replacement. The shared contest
recovery lifetime predicate now requires the captured session, an undisposed
view and a connected pane. Reads, error/success rendering, recovery actions
and their final control updates use it. Durable acknowledgement still follows
the captured attempt owner even when its originating UI expires. Regressions
must retain visible current-session failures, preserve recovery records and
perform no unintended submission.

**LOCAL-CLEANUP-1** [resolved-for-supported-context]
[severity:Medium-verification] [P2] [effort:Small]. The unchanged original
infrastructure suite reproduces the earlier 27/28 failure in the restricted
shell: Windows `taskkill` returns a credential error and the worker correctly
reports `cleanup-error`. In an approved ordinary Windows child context the
same suite passes 28/28, including its descendant-absence assertion. A separate
own-tree diagnostic confirms successful ordinary-context tree termination and
no surviving owned descendants. Preserve fail-closed behavior; use approved
ordinary-context execution when the restricted environment denies cleanup.

**FONT-DRIFT-1** [implemented] [severity:Low-verification] [P3]
[effort:Small]. The read-only
[font evidence gate](../scripts/check-font-provenance.mjs) checks byte counts
and SHA-256 values for the ten entries in
[font-provenance.json](font-provenance.json), requires each recorded font's
adjacent notice, and compares Excalidraw version, resolved URL and SRI with the
dependency lock. `--dist` additionally checks delivered build bytes. Local
checks, normal CI and evidence builds run the gate. It covers the selected
manifest entries; it does not download the archive or establish missing
authorship, applicable historical terms, complete font coverage or regeneration.

**FONT-EOL-1** [repaired] [severity:Medium-build-portability] [P2]
[effort:Small]. The five Excalidraw notice hashes record existing Windows
CRLF bytes, while Git stores normalized LF. Pin `text eol=crlf` for those
notice paths so clean checkouts preserve the recorded delivered bytes on
every host. The original notice contents, normalized blobs and manifest stay
unchanged. Future build notice bytes follow this policy; the previously
published release and its attribute policy remain unchanged. A real
fresh-checkout regression checks both autocrlf settings, source and delivered
copies, plus an omitted-rule negative control. Future
release verification must compare source evidence with an exact,
attribute-respecting checkout rather than treating every raw Git blob as
identical to checkout bytes.

**DOC-VERIFY-1** [repaired] [severity:Low-documentation] [P3]
[effort:Small]. The paired [verification guide](RELEASE-VERIFICATION.md)
now provides the published 0.3.64 asset names and source/signer SHA directly.
Use released application source `0cb96b3`, rather than a later documentation
HEAD, when constraining provenance. Preserve updater-signature, GitHub
attestation and Authenticode distinctions. The old 0.3.63 receipt remains
historical evidence; the new example changes no public asset or verification
trust root. The [audit index](AUDITS.md) links this current disposition.

Implementation and CI regressions: [solver](../src/tmath/solve.ts),
[frontend](../scripts/test-audit-frontend.mjs),
[infrastructure](../scripts/test-audit-infra.mjs),
[local check runner](../scripts/check.mjs),
[CI](../.github/workflows/ci.yml) and
[evidence workflow](../.github/workflows/build-evidence.yml).

## Open proof and maintenance branches

**ASSET-JETBRAINS** [partially-closed] [severity:Medium-provenance]
[P2] [effort:Medium]. Fresh local checks preserve the three exact pinned AGE
font matches and complete adjacent 4,399-byte OFL. Earlier author/transform
history, including exact SemiBold origin, is still unresolved. Preserve bytes
and notices while tracing pinned original distributions and conversion steps,
or prepare a separately reviewed attributable replacement. Validate text
metrics, Vietnamese glyphs, typing geometry, graph export and offline loading
before replacing assets. A new passing integrity check cannot supply missing
historical evidence.

**ASSET-LIBERATION** [open] [severity:Medium-provenance] [P2]
[effort:Medium]. Immediate identity with retained pinned Excalidraw/npm bytes
is supported. Embedded Version 1.05/Ascender-2007 metadata still differs from
the adjacent later notice history. Establish exact historical inputs,
applicable terms and conversion, or review an attributable replacement. Keep
the uncertainty explicit and preserve original bytes; do not infer a legal
violation or substitute terms from a family name. Validate scene editing,
reload, text layout, exports and offline use if a replacement is selected.

**AGE-REGEN** [open] [severity:Low-traceability] [P2]
[effort:Medium]. All 38 retained vendor files and the selected-change patch
still match the earlier inventory. That patch does not account for every
maintained parser, bounds, cancellation, viewport/export and lifecycle change.
Supply a complete pinned patch series or deterministic regeneration recipe,
including source/CSS inputs and tool arguments, then compare every generated
output. Run graph, tools, browser and asset-closure checks. Byte stability
and an inventory establish neither regeneration nor unchanged upstream behavior.

**RUNTIME-PROOF** [open-verification] [P2] [effort:Medium–Large].
Exercise installed native warning IPC, restart, backend/feature switching and
the complete solver → failed-history → acknowledgement → solver-remount
composition in an isolated installation. Separately exercise updater opt-in,
staging, normal exit, helper completion, restarted version and rollback/error.
Preserve the maintainer's active application. Require durable warnings on
failure, no wrong-owner actions and no automatic source replay. Existing
component tests and exact-release signature/provenance receipts retain their
narrower scope; they do not complete these workflows.

**CONDITIONAL-DESIGN** [documented-follow-up] [P2] [effort:variable].
Smaller recovery controllers can reduce repeated ownership decisions, but
refactoring must preserve storage obligations independently of view disposal.
Stronger execution containment, cross-process/power-loss guarantees, signing
key recovery, Authenticode and independent reproducibility require explicit
separate contracts and evidence. Run continues to permit reads/network and
compilation/debugging retain user rights as disclosed in
[SECURITY.md](SECURITY.md). No stronger promise follows from this audit,
the updater signature or a successful build.

## Validation checkpoint

Fresh unchanged cleanup reproduction: restricted exit 1 / 27 of 28; approved
ordinary-context exit 0 / 28 of 28. Provenance checks: ten manifest entries,
40 retained inventory entries, 36 npm dev/prod font-member comparisons and
67 asset/vendor/manifest paths match captured evidence. Root package/crate
version fields alone advance in the locks. No fresh upstream transformation
or legal determination is claimed. Final repair/gate results follow after
the complete affected battery.

The full local `npm run check` completed successfully in 533.81 seconds:
57 frontend, 70 shared, 29 infrastructure, 32 legacy, seven settings and
14 graph checks; type/lint/format/i18n/version/session/markup gates,
production build and closure (106 files / 237 references), source/dist
font checks, all seven sequential offline browser suites and both npm
advisory scans (zero vulnerabilities). This run preceded only the narrow
notice EOL attribute and its additional checkout regression. Final targeted
validation passed all 30 infrastructure checks, including fresh-checkout
positive/negative controls, source/dist integrity, version, format and
whitespace checks. No fresh full local Cargo battery is claimed for unchanged
native application source; the next exact-commit hosted matrix remains
separate evidence.
