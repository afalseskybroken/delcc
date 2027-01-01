# January 1, 2027 assessment — durable submission uncertainty

*Tiếng Việt: [ASSESSMENT-2027-01-01-UNCERTAINTY.vi.md](ASSESSMENT-2027-01-01-UNCERTAINTY.vi.md).*

This follows the [historical intent-work assessment](ASSESSMENT-2027-01-01-INTENTS.md)
at baseline `3b816509b843a382243aa25505fb560e5d15f4ff`. Its INT-4 documented a
confirmed reliability gap: public/homework submission uncertainty belongs to a
mounted solve pane and can disappear on navigation, remount or restart. The
user requested a repair after that earlier scoped audit. The current work adds
durable local uncertainty metadata, separately from regular contest receipt
recovery. Source remains **0.3.64-alpha, unreleased**; an existing executable
does not acquire these changes from a source update.

## Adjudication and repair scope

| ID | Finding and action | Severity / priority / effort |
| --- | --- | --- |
| UNC-1 / prior INT-4 | Confirmed: pane-local uncertainty can disappear after a public/homework POST with no definitive outcome. Persist minimal account/context-scoped attempt metadata before dispatch. | Medium reliability / P2 / Medium |
| UNC-2 | Adjacent asynchronous ownership risk: a new persistence wait can permit session, route or eligibility changes before dispatch. Capture the intended request and recheck ownership immediately before sending. | Medium reliability / P2 / Small |
| UNC-3 | Self-review: a shared finite store lets one account consume another's capacity, while warnings tied to inaccessible routes cannot be managed. Partition capacity by owner and expose an owner-wide history manager independently of problem/history API success. Repaired locally; evidence and remaining platform limits appear below. | Medium reliability / P2 / Medium |
| UNC-4 | Self-review: an initial null bridge probe in a Tauri context could select browser storage and bypass existing native warnings. Honor both Tauri context markers, fail closed on native probe loss and preserve exact-attempt/malformed-store boundaries. | Medium integrity / P2 / Small |
| UNC-5 | Self-review: contest acknowledgement compared UUID case differently from save/collision handling. Make acknowledgement case-insensitive while retaining owner filtering. | Low defensive consistency / P3 / Small |
| UNC-6 | Follow-up self-review: the frontend accepts unknown top-level envelope fields that the native validator rejects. Require exactly `version` and `attempts`, preserving unsupported bytes. | Low validation consistency / P3 / Small |
| UNC-7 | Follow-up self-review: alternate-backend existence guards can lock switching after an empty acknowledgement, while direct writes can bypass incomplete guards. Preserve unresolved/invalid alternate records, permit deliberate clearance and enforce guards on reads and writes. | Medium recovery availability / P2 / Small–Medium |
| UNC-8 | Independent final review: lowercasing can expand an otherwise bounded owner beyond the saved-record limit. Recheck the canonical owner before persistence; retain valid expanded owners within the limit. | Low browser-development reliability / P3 / Small |

**UNC-1** `[locally-verified][P2][medium]`. Persist a UUID, account,
public/homework scope, problem code and creation time before making the submit
POST. Retain the record when dispatch has occurred but no definitive response
exists, even if the original pane has gone away. Reopening that context must
show the unresolved state and require explicit history review before another
attempt. Store no source or credentials in this separate record. Acknowledging
history is a local user decision, not evidence that the judge accepted or
rejected the earlier request.

**UNC-2** `[locally-verified][P2][small]`. Snapshot account, scope,
problem, language, source, provider and session token before the first asynchronous
step. After durable preflight, recheck current session and submission eligibility
immediately before dispatch. If the request was never sent, clear only that
attempt. If dispatch already occurred, a later session/view change must not
discard the uncertainty. Separate persistence completion from permission to
repaint the current pane; an obsolete pane cannot write into its replacement UI.

**UNC-3** `[locally-verified][P2][medium]`. Give each normalized
account its own bounded store so filling one account cannot exhaust another's
record allowance. List all of the current owner's public/homework markers in
Submissions, including contexts whose problem or history request now fails.
Permit deliberate history acknowledgement of an inactive exact attempt without
reopening its old solve route. Keep in-flight attempts protected and preserve
unreadable data. Capacity is a safety bound, not a reason to expire unresolved
outcomes or silently evict another account's records.

**UNC-4** `[locally-verified][P2][small]`. Serialize local store
operations, validate the complete bounded envelope and retain its bytes on
unreadable or unsupported data. Recognize both `__TAURI__` and
`__TAURI_INTERNALS__` contexts before selecting storage: even the first failed
native bridge probe must block dispatch instead of reading a different browser
store. Pin that choice for the module lifetime. Match acknowledgement and
completion to exact scoped IDs so late results cannot clear newer warnings.
Local claims protect concurrent panes in this renderer; storage errors stay
visible and never imply a cleared warning.

**UNC-5** `[locally-verified][P3][small]`. Compare contest intent UUIDs
case-insensitively during acknowledgement, matching the store's existing
validation and collision policy. Retain normalized owner matching and exact
record removal, so a different account cannot acknowledge the record. This
repairs an inconsistent local lookup, not a demonstrated server authorization
weakness. Validate that an uppercase representation removes the intended record
for its owner while another owner's attempt and the saved payload remain
unaffected. No contest endpoint or resend behavior changes.

The following findings were added during the January 2, 2027 continuation
(Asia/Bangkok). The report keeps its original January 1 filename. These arose
while reviewing the unpublished repairs. Local results and remaining platform
proof boundaries are recorded below.

**UNC-6** `[locally-verified][P3][small]`. The renderer's strict
record checks do not reject unknown top-level envelope fields, while the new
native validator does. Require an object containing exactly `version` and
`attempts` before accepting the store. Extend the browser/native malformed-data
matrix so an unsupported envelope is rejected without writing, dropping fields
or sending a POST. This aligns preservation and validation across backends;
no credential disclosure or remotely reachable exploit was established.

**UNC-7** `[locally-repaired-platform-proof-open][P2][small–medium]`. Refuse
to hide an unresolved or malformed alternate-build store, including during a
direct native write. An existence-only check is insufficient: acknowledging the
last warning may leave a valid empty envelope that permanently blocks switching.
Successful explicit clearance must remove or safely recognize that empty state
without treating unreadable data as empty. Test both backend directions, failed
clearance and direct-write preservation. No automatic migration is added.
Installed cross-configuration behavior remains unverified until actual receipts.

**UNC-8** `[locally-verified][P3][small]`. Enforce the owner
length bound after canonicalization as well as on input. Two hundred U+0130
characters lowercase to 400 UTF-16 units; the browser could previously write a
marker that its own reader rejected. Reject that expanded owner before any
write, and test that 100 such characters expand to the valid 200-unit boundary
and reload correctly. Native validation already rejected the oversized record.
Judge-username reachability was not established; this is a bounded browser-
development operational fix, not an observed account or server vulnerability.

## Behavior and privacy boundary

The implementation uses a separate store for each normalized account owner.
The native store name is `submission-warning-<digest>`, where the digest
is the unpadded base64url SHA-256 of UTF-8
`delcc-submission-uncertainty-v1:<normalizedOwner>`. The 62-character ASCII name
keeps raw usernames out of native paths; the digest does not make account data
anonymous. Plain-browser development uses the localStorage key
`delcc-submission-uncertainty-v1:<encodeURIComponent(normalizedOwner)>`. Each
account's version-1 envelope holds at most **32 records / 64 KiB**. Backend
selection recognizes both Tauri context markers and is pinned for the module
lifetime. A null probe in an actual Tauri context fails closed from the first
operation; losing a previously working bridge likewise cannot switch the native
store to plaintext browser persistence. Native commands `submission_warning_get`
and `submission_warning_put` deliberately select their backend at compile time.
Windows with `secure-store` retains the existing DPAPI names and bytes under
`secure/<name>.bin`. Other native builds use metadata JSON at
`<app_data>/submission-warnings/<name>.json`, with owner-only Unix permissions
or an owner/SYSTEM Windows ACL. That backend is plaintext private usage metadata,
not encrypted credential storage. It validates the bounded schema and owner/name
digest association, uses a fresh temporary file and atomic publication, and
rejects invalid existing bytes instead of replacing them. A native runtime
failure never selects another backend. Credential and exact-source contest
storage keep their existing DPAPI requirement; this metadata backend does not
extend their platform support.
Each record contains only an attempt UUID, normalized account owner, `public` or
`homework:<key>` context, exact problem code and creation time. There is no
source, password, access/refresh token, language or saved receipt payload.
Account/context metadata remains private usage data despite this smaller scope.

These records have no automatic age-based expiry: time alone cannot establish
what happened at the judge. A positive documented submission ID or a definite
rejection can resolve its own attempt; ambiguous transport/session/malformed
outcomes retain the marker. Explicit history acknowledgement removes a local
warning only. It cannot cancel, revoke or determine the status of a server
submission. A full or unreadable store requires user action before further
dispatch; invalid data, including foreign-owner rows, is not silently reset.
The owner-wide Submissions manager provides local acknowledgement without
requiring a successful problem or history fetch. It does not itself verify
that the user reviewed the server's authoritative history. In-flight claims
and serialized operations coordinate this renderer only, not other independent
processes. Restart restores an unresolved warning, not a resumable job.

No public/homework receipt endpoint is invented. No background submission,
automatic POST retry, source replay or exactly-once guarantee is added. Existing
regular-contest recovery remains a different mechanism with its saved exact
payload and documented receipt lookup. See [SECURITY.md](SECURITY.md) for the
network and persistence disclosures.

## Adjudication of the independent local review

The next independent review froze the unpublished source based on `3b816509`
at 16:32:07 UTC on January 1, 2027. Its findings concern that snapshot, rather
than a released binary or a later commit. We accepted all three concrete
change requests below. Earlier isolated successes do not overturn its failed
full check or establish a passing final battery. The review established no
new Critical/High vulnerability, wrong-account POST, credential disclosure or
actual duplicate judge submission.

| Review claim | Adjudication and action | Severity / priority / effort |
| --- | --- | --- |
| CHECK-1: extracted debugger disposer lacks `unsubscribeUncertainty` | Confirmed test-integration defect. Bind a counted callback in the fixture and retain production cleanup and debugger cancellation. | Medium verification reliability / P1 / Small |
| PERSIST-1: contest intents select browser persistence after the first desktop bridge failure | Confirmed inherited boundary inconsistency. Apply strict pinned native/browser classification to the older source-bearing store. | Low conditional privacy; Medium recovery integrity / P2 / Small |
| PERSIST-2: mandatory warning persistence requires Windows DPAPI | Confirmed source composition. Provide a deliberate native metadata backend instead of dropping durability or silently using localStorage. Installed non-Windows behavior was not exercised by the review. | Medium compatibility / P1 / Medium |
| Earlier SEC-R3 credential-deletion race | Closed in `4046ab7`, retained by baseline `3b816509`. The independent old/new reproduction and 21 focused fixtures support closure; live revocation and native restart remain separate. | Prior finding closed / no new repair |
| UNC-1–UNC-3 lifecycle, request ownership and owner-wide management | Supported in inspected implementation and controlled regressions. Keep exact-attempt checks and the manager outside the history feed's error boundary. | Medium reliability / P2 / locally verified; installed-platform limits below |
| UNC-4 native classification | Supported for the new warning module; PERSIST-1 correctly identifies the older contest store's remaining inconsistency. | Medium integrity / P2 / Small |
| UNC-5 alternate-case acknowledgement | Supported narrow consistency repair. No authorization bypass was established. | Low defensive consistency / P3 / Small |

**CHECK-1** `[locally-verified][P1][small]`. The production disposer gained a valid
subscription cleanup dependency, while the test extracts that return expression
without its surrounding declarations. Supply a counted `unsubscribeUncertainty`
fixture and assert that repeated disposal unsubscribes once. Preserve existing
save, editor/listener cleanup and debugger Stop assertions. Run the unchanged
frontend gate after the repair, then the complete umbrella; an adapted diagnostic
harness is evidence of the cause, not a substitute for the blocking suite.

**PERSIST-1** `[locally-verified][P2][small]`. Detect both native context markers before
permitting browser storage and pin the backend choice. An initial missing bridge
or later bridge loss must reject contest list/save/acknowledge without reading
or writing localStorage, preserving native bytes and exact source payloads. Keep
genuine browser development supported. Test both markers, ordinary native
operations and bridge loss; do not migrate or reset an unreadable record. The
conditional plaintext exposure requires a degraded desktop bridge and local
storage access, not a demonstrated remote attack.

**PERSIST-2** `[locally-verified][P1][medium]`. Mandatory preflight correctly refuses a
POST that has no durable warning, but composing it with a DPAPI-only command
blocks public/homework submission on other native platforms and feature builds.
The dedicated warning commands now select an explicit bounded native backend
for this metadata-only record, preserving strict validation, owner partitioning
and atomic publication. Keep credential
and exact-source encryption contracts separate. Document platform privacy and
support limits, test actual backend save/read/finish and failed publication,
and retain zero-dispatch behavior whenever durability cannot be established.

## Open review branches and next audit targets

These are retained work/proof boundaries, not additional confirmed exploits or
claims that all wider repository issues were repaired in this pass.

**PROOF-1** `[open][P2][effort:medium][severity:verification]`. Exercise a clean
native store on each supported OS and relevant feature selection, reopen an
unresolved marker after process restart, and connect it to an offline judge
fixture. Confirm dispatch follows persistence and failed writes preserve old
bytes. Compilation and bridge mocks cover different boundaries; neither alone
establishes installed GUI, native protection, restart or power-loss behavior.
Record exact source, platform and commands for each real result.

**MAINT-1** `[open][P2][effort:small–medium][severity:maintainability]`. Extract the
owner-wide warning manager from the large `TmathApp.submissions` controller into
a focused component with explicit mount/dispose ownership. Retain its sibling
error boundary, session/generation checks, exact-attempt acknowledgement and
text-only sinks. Keep existing manager and feed regressions during extraction.
Controller length is a maintenance concern, not independent evidence of a
runtime vulnerability or a reason to weaken lifecycle guards.

**PROOF-2** `[open][P2][effort:medium][severity:verification]`. Add one complete
solver → actual Submissions route → solver-remount scenario using the real
warning module and a stub judge. Hold the dispatched request across navigation,
fail the history feed, and verify the marker remains manageable and no second
POST occurs without explicit acknowledgement. This supplements existing layered
store, solver and manager fixtures; those fixtures must remain individually
useful for diagnosing an ownership regression.

**UX-1** `[open][P3][effort:small][severity:usability]`. Localize the storage
module's diagnostic messages across all three dictionaries without exposing
private record contents. Preserve distinct unavailable, full, corrupt and
changed-attempt errors, and keep errors actionable through the existing local
manager. Translate only presentation; serialization, validation and dispatch
decisions must not depend on translated text. Complete bilingual evidence and
index updates only after collecting actual final verification receipts.

**ROADMAP-1** `[open][P2][effort:varies][severity:scope-dependent]`. Retain the
earlier roadmap for packaged GUI/updater lifecycle, local execution containment,
dependency maintenance notices, asset provenance, signing/reproducibility and
larger schema/controller work. This review did not re-audit or close those
areas. Carry forward their original evidence limits and prioritize a concrete
reproduction or support commitment before expanding scope. An uncertainty-store
repair does not establish general application security or full Official parity.

## Verification status

Local implementation and regression evidence support the repairs above. The
original independent review's failed snapshot remains a historical result; its
later repaired-source checks are recorded separately. The documentation review
and corrected handoff guidance continue in
[DOCUMENTATION-REVIEW-2027-01-02.md](DOCUMENTATION-REVIEW-2027-01-02.md).

| Collected check | Actual result and scope |
| --- | --- |
| Final full local umbrella | Exit 0 in **633.98 seconds**, completed January 2, 2027 at **00:50:09 Asia/Bangkok**. Its own log confirms **70 shared**, 53 frontend, 28 infrastructure, 32 legacy, 7 settings and 14 graph checks, including UNC-8. Runtime/types/lint/format/i18n/version/Markdown/session gates also passed. |
| Final build/browser/advisory coverage | Vite and closure passed: 106 files / 237 references. All seven offline Chrome suites ran sequentially and passed, including Workspace 20/20 and the uncertainty editor/manager scenarios. Both npm advisory runs reported zero vulnerabilities; policy used the actual production audit exit. |
| Previous complete frontend/build/browser/advisory battery | Exit 0 in 720.91 seconds on the preceding 69-shared source; retained under `pre-final-69`. This is not substituted for the current 70-shared result. |
| RustSec | Exit 0; six allowed maintenance/unsoundness warnings remain visible. No new all-clear maintenance claim is made. |
| Windows default native build/test/Clippy | Locked build passed; tests: 111 passed, 16 ignored, zero failed; all-target Clippy with `-D warnings` passed. Ignored tests were not executed by this command. |
| Windows feature compilation | All five no-default selections passed: none, `custom-protocol`, `fonts-enum`, `job-mem-cap`, and `secure-store`. These are compile checks, not installed-platform exercises. |
| Portable warning backend without `secure-store` | Two actual native tests passed on Windows, covering schema/namespace and portable filesystem round-trip, failed publication/clearance and corrupt-byte preservation. This does not establish installed Linux/macOS restart. |
| Independent negative controls | Four selected baseline tests passed; four in-memory defects each failed their intended regression: contest initial-native fallback, warning initial-native fallback, stale completion and renderer-only persistence. Source hashes were unchanged during the controls. The controls precede UNC-8 and do not test its Unicode case. |
| Retired historical E2E CLI | Four separately executed invocations produced the expected refusal diagnostic and exit 2; the replacement imports only `sys`. This validates retirement, not live judge or application lifecycle behavior. |

Maintainer-local receipts are `native-results.json`, `features-results.json`,
`metadata-no-secure-results.json`, `negative-controls.json`, and the retained
umbrella result/log, plus `retired-probe-validation.json`. Their real exit codes
are recorded independently of log pipelines. The collected final umbrella
result is newer than its launch and matches the 70-shared log; the earlier
69-shared result is preserved separately. Application source stayed frozen
through the final run. Subsequent documentation edits and the retired E2E CLI
were reviewed separately; they do not claim another application runtime result.

UNC-7 is repaired in inspected code and has targeted native clearance/corruption
coverage. Both directions of an installed feature-build switch, cross-process
coordination, power-loss durability, packaged GUI/native DPAPI restart, macOS
execution, live judge history and server revocation remain unexecuted proof
boundaries. Fixture and compilation results do not close those branches.
Publication and exact-commit hosted CI remain pending in this local report;
no new Release or replacement of the running binary is claimed.

## January 2 publication and exact-source CI receipt

The pending publication checkpoint above was resolved. Application repair
`6a42dd39180d8281afcb3d9c89c3779f33702d34` and documentation follow-up
`8ff6de1ee01081d390460bfb716ab4a56a29a704` were pushed non-force to main.
[CI 53178029936](https://github.com/afalseskybroken/delcc/actions/runs/53178029936)
passed all ten jobs at the latter full SHA, including successful Windows/Linux
build/test, PDB producer/wire, GDB, File I/O and Clippy steps, RustSec, frontend,
browser and all five independent feature jobs. January 2 read-only GitHub API
verification confirmed the exact head and job/step conclusions; that API check
does not claim a new raw-log review or a binary verification.

The final 70-shared local battery and native results above remain separately
attributed. Installed platform/restart/feature switching, full route composition,
cross-process/power-loss, packaged updater and live judge proofs remain open.
The [January 2 audit adjudication](ASSESSMENT-2027-01-02.md) records the next
review and narrow stale-status repair. Source `0.3.64-alpha` remains unreleased.
