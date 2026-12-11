# Claude Sonnet 5.5 PR #5 review adjudication — 2026-12-10

Review target: local `delcc-PR5-verification-2026-12-09.md`, PR #5 head
`b142282dc2d56b0edbe825b36b56a9d9f3b98c8d`, and its supplied `notes.zip`.
Current integration target: `main` at `0d1c27325489be4e62fd51b901704e8d8e2b84cf`.
This is an adjudication and source sweep, not a claim that new hosted or release
checks have passed at the opening checkpoint. The final publication receipt below
records the checks subsequently completed.

## Claim dispositions

**Linux pp1–pp8 observations — attributed, not independently rerun.** The ZIP
contains the probe source and aggregate A/B text, but not raw per-run logs. The
small sample counts and Linux-only pipe limitations are accurately disclosed.
The pp2 nonce forgery is possible because the debuggee shares the Python process
and can read its wrapper. This affects its own debug session, does not cross an
OS privilege boundary, and is already disclosed in `SECURITY.md`. The retained
pack is in `tools/audit-fixtures/sonnet-pr5-2026-12-09/`; its README preserves
provenance and explicitly says it is not an asserted regression suite.

**Partial control-line stall — confirmed fixed.** [severity:P3]
[state:source-fixed-local-verified]
[effort:medium][vector:frame-and-drain-partial-lines] An unterminated write can
prefix a later PDB marker. The producer now puts a leading separator and the
whole control frame in one write, and the reader drains partial lines. The
`production_pdb_partial_control_prefix_smoke` covers the path and is selected by
the existing Windows/Linux production PDB CI filter. Prior Linux probe numbers
remain reviewer-attributed; the older smoke/run receipts apply only to their
recorded source revisions.

**Monaco font drift — fix and fixture confirmed; original long-session video
not independently reproduced here.** The editor refreshes metrics after font
loading and guards disposal. `scripts/test-tmath-editor.mjs` exercises delayed
font loading, caret geometry, typing, undo and ownership; prior hosted browser
CI passed at its recorded PR head. This fixture does not prove every timing or
font condition from the user's video is resolved.

**Elevated-token privilege question — source risk confirmed, exploit not
reproduced.** At the reviewed head, non-traversal privileges were disabled but
left in the token, with no refusal of an elevated caller. The review correctly
called this a question rather than a demonstrated exploit. The fix in this
integration uses `SE_PRIVILEGE_REMOVED` for every held privilege except
`SeChangeNotifyPrivilege` when already enabled. A Windows token test now verifies
the other privilege is absent and that re-enabling it returns
`ERROR_NOT_ALL_ASSIGNED`. This closes the token-privilege restoration path in
source; local Windows unit tests now pass, but no genuinely elevated
interactive-run control was available. Hosted confirmation subsequently passed,
as recorded in the final receipt below. The
Administrators-group deny-only adjustment remains best-effort and is disclosed
separately in `SECURITY.md`.

**P3 probe-pack retention — fixed.** The two supplied files are now retained in
the repository with a provenance note. They remain audit fixtures, not routine
CI gates; production PDB smokes continue to be the asserted CI checks.

**Guidance path count — audit typo, not a shipped broken path.** The review says
five references are absent but lists four. Those four (`tools/unwrap-bundle.mjs`,
`scripts/test-unwrap-bundle.mjs`, `docs/api-docs.md`, and
`tools/carve-account.txt`) are intentionally maintainer-local or ignored. No
fifth missing path is identified by the supplied report, so its count should be
four unless the reviewer supplies the omitted path.

**Ready-to-merge recommendation — stale at current state.** At review time PR #5
was based on `d3e0af9`. On December 10 GitHub reported it OPEN and CONFLICTING
against its old base after `main` advanced. Its nine-job run and the reviewer's
local checks are valid only for their recorded heads. The integration carries
the reviewed source changes onto current main and requires fresh checks. No
merge-readiness claim is made until those checks pass.

## Fresh source sweep

The sweep inspected the changed runner token, PDB framing/reader, Monaco font
refresh and associated Windows/Linux tests. It found no additional confirmed
defect in those scoped areas. It retains two material proof limits: the original
Monaco long-session recording has no new equivalent end-to-end replay, and a
genuinely elevated interactive token was not available for runtime testing.

The post-release privilege hardening requires machine version `0.3.62-alpha`
and release name/tag `v0.3.62a-alpha` under the repository's seven-file version
rule. The local checkpoint below records completed checks. Exact-commit hosted
CI, hosted artifact/source verification and publication are separate gates.

## Tagged finding register and local checkpoint — December 11

| Claim | Severity | State at this checkpoint | Effort | Fix vector |
| --- | --- | --- | --- | --- |
| SNT-01: restorable disabled privileges | P2, source risk; exploit not reproduced | Fixed; local Windows verified | Medium | Remove held privileges except already-enabled traversal; inspect all remaining identities and reject re-enabling a removed privilege |
| SNT-02: missing retained probe pack | P3 | Fixed; exact supplied source/summary retained | Low | Preserve attributed input bytes and disclose absent per-run logs |
| MP-01: Monaco font drift | P2 | Fixed in source and controlled browser fixture | Medium | Refresh cached metrics after initial and later font loads; retain editor/model ownership |
| Partial PDB control line | P3 | Fixed; producer and production smokes passed | Medium | Write separator and complete frame once, flush, and drain bounded partial noise |
| Linux pp1–pp8 rates and same-process nonce forgery | Limitation, not a new OS-boundary finding | Reviewer-attributed; no independent rerun | Medium | Keep raw-evidence and process-isolation limits explicit |
| Missing-path count | Documentation typo | Adjudicated: four listed, not five | Low | Retain private-tooling scope; do not invent a fifth path |
| Merge recommendation | Process status | Superseded by fresh integration | Medium | Validate the integrated source and bind release evidence to its full commit |

Fresh local validation passed: clean lock installation, TypeScript, runtime,
versions, i18n, Markdown 28/28, session 29/29, infrastructure 18/18, shared 23/23,
frontend 42/42, graph 11/11, security markup, 16 producer fixtures, Vite and dist
closure (107 files / 238 references), plus all five offline Chrome suites.
Windows locked build/test passed 84 tests with 11 intentionally ignored; all-target
Clippy passed with warnings denied. Seven explicitly selected production PDB
smokes passed, including timeout/recovery and partial-line cases. A fresh
production npm advisory report passed with zero at every severity.

The local optimized Windows build completed in 9m04s. Its 18,057,728-byte
executable has SHA-256
`F947B5F737127199D1C7824B189ACF898B5BDD4A19B211D5A783F50B684C115A`.
All 14 real Python/C++ ACL launch assertions passed against that exact file:
ordinary and traversal-denied starts, denied working-directory traversal,
preserved program stderr, C++ LOW integrity, and continued refusal of explicit
target-file execution denials. The three temporary deny ACLs were restored.
This local binary is unsigned; it is not automatically the published artifact.

## Open evidence branches

**[ELEV-01][severity:P2][state:open-proof-limit][effort:medium]
[vector:elevated-runtime-controls].** The duplicated-token regression establishes
privilege removal for its fixtures; it does not establish the resulting group
state in a genuinely elevated interactive launch. The Administrators and NETWORK
adjustments remain best-effort. A follow-up should capture the actual child's
privilege and group state from an elevated disposable session, compare enabled,
disabled and absent traversal, and retain ordinary-user controls before claiming
broader elevated containment. No elevated exploit is established here.

**[MONACO-01][severity:P2][state:open-original-video-proof][effort:medium]
[vector:replay-original-typing-conditions].** The delayed-font regression covers
changed glyph width, caret alignment, typing, middle edits, undo and disposal.
The original recording has not been independently replayed under the same
long-session conditions. Preserve this scope when describing the repair. If
drift recurs, capture the selected font, zoom, display scaling and load timing,
then add a focused fixture for the observed condition before broadening the
claim beyond the current passing browser control.

**[PDB-01][severity:P2][state:disclosed-process-boundary][effort:high]
[vector:separate-debuggee-and-control-trust].** A debuggee sharing Python's
process can inspect its wrapper, learn the nonce, forge frames or interfere
with control I/O. The framing repair addresses partial output, not that trust
boundary. Broader hostile-debuggee isolation would require a separate trusted
controller and a protocol whose secrets and I/O the debuggee cannot access.
Keep the unsandboxed debug disclosure, bounded refusal behavior and timeout/Stop
tests while evaluating that architectural change separately.

**[REL-01][severity:P2][state:publication-gates-pending-at-checkpoint]
[effort:medium][vector:bind-source-ci-and-release-bytes].** Local validation
does not identify a future hosted binary. Require fresh CI at the final full
commit, verify every tracked source blob in hosted build evidence, check the
actual release executable with the ACL controls, and compare uploaded/downloaded
asset hashes before claiming publication complete. The release page should
record those exact receipts. Unsigned evidence authenticates neither publisher
identity nor independent reproducibility; neither is claimed by these checks.

## Final publication receipt — December 11

The integration is published on main as merge
`43b04c11a13a1868c4152ba5f94fb7d39ce9fd9d`; GitHub reports PR #5 MERGED.
[CI run 48707251844](https://github.com/afalseskybroken/delcc/actions/runs/48707251844)
passed all nine jobs at that exact commit. Downloaded logs confirm Windows
84 default tests passed (11 ignored), Linux 72 passed (8 ignored), and seven
explicitly selected production PDB smokes passed with none ignored on each
platform. The five independent Windows feature checks and five offline browser
suites passed.

[Unsigned build-evidence run 48707251814](https://github.com/afalseskybroken/delcc/actions/runs/48707251814)
passed with Node 22.13.0, npm 10.9.2 and Rust/Cargo 1.90.0. All 229 recorded
tracked-file hashes/lengths match Git blobs at the source commit, tree
`9379fb50b6fa447ec03e8285796eacdc68a9669e`. Its 17 recorded successful
commands match checks.json, artifact/toolchain hashes match, and the ZIP member
matches the executable. Optional provenance was skipped.

The exact hosted release executable passed the same 14 real Python/C++ ACL
launch assertions as the local build; all temporary deny ACLs were restored.
Its 18,255,872 bytes have SHA-256
`CA8AEB11EEE1A97AD51BAC31B877843033192DE3D9DD7C131CED1623A5679D29`.
This hosted executable, not the different local-toolchain build, is the published
artifact. The 9,039,089-byte ZIP has SHA-256
`B9D99A908A4249F7FA7191290797FD56F0AD9D838A5FE1E5F92209E71A836815`.

[Prerelease v0.3.62a-alpha](https://github.com/afalseskybroken/delcc/releases/tag/v0.3.62a-alpha)
was published at 03:56:27 UTC (10:56:27 Asia/Bangkok). Its tag resolves to the
full source commit above. The three downloaded assets match staging and GitHub's
digests; the ZIP contains only the identical delcc.exe; hash.txt contains only
the executable digest. Bilingual notes read back identically after newline
normalization. Initial download timeouts required retry/resume; only completed
matching downloads are counted in this receipt.

**[REL-01][severity:P2][state:closed-scoped-verified][effort:medium]
[vector:bind-source-ci-and-release-bytes].** The publication gates listed at the
earlier checkpoint are now satisfied for this source/artifact pair. ELEV-01,
MONACO-01 and PDB-01 retain the proof/architecture scopes stated above. The
binary remains unsigned, with no independent reproducible-build claim. This
documentation follow-up records publication after the release commit; it does
not relabel the binary as built from a later prose-only revision.
