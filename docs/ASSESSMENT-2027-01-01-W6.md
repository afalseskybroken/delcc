# January 1, 2027 assessment adjudication — wave 6

*Tiếng Việt: [ASSESSMENT-2027-01-01-W6.vi.md](ASSESSMENT-2027-01-01-W6.vi.md).*

The independent follow-up reviewed `d79cd79e84d568a658a1a9cdcd0a0b47cb2b5f7d`.
It confirms the four [wave 5](ASSESSMENT-2027-01-01-W5.md) repairs for their
documented scenarios and identifies another credential-cleanup race in the
optional WIP interface. This record adjudicates that race and the smaller
documentation, historical-data and regression-coverage claims. Source remains
**0.3.64-alpha, unreleased**; the [published binary](RELEASE-2027-01-01.md) and
the maintainer's running executable are separate artifacts.

## Findings and actions

| ID | Adjudication | Severity / priority / effort |
| --- | --- | --- |
| SEC-R3 | Confirmed: deleting active A, then unrelated B while A's profile write waits, can suppress A's logout and retain its separate auth record. Optional WIP path, not default TMATH. | Low security / Medium lifecycle reliability / P2 / Small |
| S1 | Self-review of the earlier handler: a failed local lock check could advance the login generation and clear the recorded owner without replacing the actual auth session, suppressing the same required cleanup. | Low security / Medium lifecycle reliability / P2 / Small |
| S2 | Self-review: a later failed profile write can report to a status node detached by logout rendering. | Low–Medium reliability / P2 / Small |
| S3 | Self-review: a failed or pending replacement network login advances the auth intent without replacing the prior token, allowing deletion cleanup to lose that token's owner. | Low security / Medium lifecycle reliability / P2 / Small |
| T1 | Confirmed test gap: config crypto test title claims selection coverage but exercises deletion only. No separate handler defect established. | Low verification / P2 / Small |
| D1 | Confirmed: SECURITY's first-visit catalogue/progress explanation is stale. | Low documentation / P2 / Small |
| M1 | Confirmed historical-data ambiguity: old empty expectations cannot reliably be classified as intentional no-output or absent answers. New importer repair remains valid. | Medium functional / P2 / Small–Medium |
| V1 | Reviewer's restricted-context worker-cleanup check failed; unchanged normal-context infrastructure retry passed. Its original umbrella remains failed. | Verification boundary, not confirmed product defect |

**SEC-R3/S1** `[fixed][P2][small]`. Separate ownership of captured authenticated
session cleanup from ownership of UI repainting. Unrelated profile actions or
selection changes cannot cancel logout for the deleted account's unchanged auth
session. The captured auth version permits same-session refresh rotation;
identical token-object ownership also permits cleanup after a pending or failed
replacement intent advances the version. A newly installed token, including a
new session for the same account, is protected. Local lock verification retains
the prior authenticated owner. Preserve a different selected profile and show
incomplete durable deletion honestly. No judge endpoint or permission was added.

**S2** `[fixed][P2][small]`. Track the newest complete legacy profile snapshot
save. Logout drains saves queued while it waits, rechecking auth ownership after
each wait, before replacing the old DOM. The final snapshot's durability feeds
the visible logout warning. A successful newer complete snapshot covers earlier
profile writes; a failed final save remains an error. Deletion does not restore
an earlier failure warning after logout has established the final outcome.
Regressions hold the second write independently and replace status nodes on
render, checking warnings on the current DOM. No extra disk writes or
cross-session error routing were introduced.

**S3** `[fixed][P2][small]`. Keep the previous authenticated owner while a
replacement password request is pending. The fresh-token listener detaches that
owner when replacement credentials actually install; profile resume binds after
seeding. If a rejected request still retains the same token and its owner profile
has been removed, clear that session even when the initiating UI is stale.
Deletion can invalidate an unfinished replacement attempt, but an already
installed replacement survives. Behavioral checks cover rejection timing,
overlapping failed attempts, refresh rotation and successful identity handoff.

The session association is the authenticated profile ID, not merely the current
selector value. A baseplate session without a bound profile cannot be reliably
identified from historical saved-profile selection; deleting that selected
record does not log out an unbound or different account. Explicit Logout remains
available. A UI lock is not encryption of an already running auth session.

**T1** `[fixed-tests][P2][small]`. Both config set-lock and clear-lock now exercise
target deletion, config selection, profile selection and changed-input-only
invalidation while hashing/verification is held. Assert that obsolete results
cannot change live profiles, clear newer input or persist stale state. Retain
the earlier Google handoff, delayed logout, lock selection and refresh-rotation
regressions. These are behavioral tests against production handlers, with
controlled external dependencies.

**D1** `[fixed-docs][P2][small]`. Both SECURITY versions now distinguish ordinary
server-paged problems/progress from explicit or saved global sorts that trigger
catalogue scans. Document actual page caps, bounded retries, adaptive pacing and
memory-cache lifetime, without asserting that pacing prevents all 429s. Also
disclose local testcase pools shared by problem code across layouts/accounts.
There is no networking behavior change in this correction.

**M1** `[documented-policy][P2][small-medium]`. Preserve old stored strings and
intentional no-output checks. The [upgrade guide](TESTCASE-EXPECTATIONS.md)
explains backup/export, deliberate per-case Check review, save-failure recovery
and append-only reimport semantics using existing controls. A shared-schema
upgrade fixture checks unchanged loading, explicit user review, save/reload,
portable roundtrips and same-input null/empty coexistence. No automatic
migration, provenance inference, review prompt or persistent acknowledgement
marker is claimed.

## Verification and interpretation

The new deletion regressions execute actual auth, profiles and vault modules,
actual handlers and token listener, with controlled API, secure store, DOM and
timers. Fresh module instances test memory-backed store restoration. They do
not establish native DPAPI restart behavior or live server revocation. The
historical-data fixture executes the shared schema and persistence; it does not
infer the user's original intent.

An initial complete local `npm run check` passed with 26 legacy checks and 53
shared checks before the final S3 changes. The frozen final legacy suite now
passes **32 checks** using the fresh worktree dependency installation, without
a module-resolution fallback. All **nine in-memory negative controls** fail at
their expected assertions: old two-delete behavior, removed session protection,
omitted final-snapshot draining, obsolete warning replay, version-only ownership,
premature owner clearing, omitted rejected-login cleanup, missing fresh-token
detachment and incorrect resume-binding order. Source hashes are unchanged
across those control runs; only evidence copies receive the injected variants.

The final full **`npm run check` passed**, exit 0 in 470.7 seconds, on the frozen
source with 32 legacy and 53 shared checks. Runtime, TypeScript, lint, configured
formatting, i18n/version parity, the remaining regressions, Vite production build,
all seven sequential offline browser suites and advisory gates passed. Distribution
closure checked 106 built files and 237 asset references; production and
all-dependency npm audits reported zero findings. The nine negative controls
above passed their expected-failure checks separately.

Hosted CI is pending at publication and recorded separately. Native source is
unchanged and this wave has not rerun the full local Cargo battery; the ensuing
hosted workflow will run its complete platform/feature matrix. Earlier native
results remain evidence only for their own completed runs.

Local and exact-source hosted outcomes are recorded separately after execution.
The incoming review independently observed all ten hosted jobs succeeding at
the prior SHA; its successful focused continuation does not change the failed
restricted-context umbrella receipt. Earlier owner-authenticated Linux logs and
local native counts remain evidence for their named runs, not new checks here.

## Carry-forward claims and open work

The review's architecture/feature inventory and subjective scores are not
benchmarks, coverage measurements or a new exhaustive certification. Prior F1–F4
remain closed for reproduced scenarios. The source/release distinction, six
Linux dependency notices, execution privileges and worker lifecycle limits
remain accurately scoped in [wave 5](ASSESSMENT-2027-01-01-W5.md).

- **[dependencies][P2][medium maintenance][medium-large effort]** Follow supported
  GTK/WebKit/Tauri upgrade paths for five unmaintained notices and glib unsoundness.
  The incoming fresh RustSec receipt has no vulnerability-list entries, but six
  notices remain. Do not suppress them or infer an application exploit. An
  unrelated framework/dependency replacement would require its own compatibility
  work and platform checks; no dependency manifest changes belong to this repair.
- **[maintainability][P2][medium][large effort]** Incrementally extract profile,
  route and request-policy controllers and validate API envelopes at runtime.
  Preserve production integration behavior across current and legacy layouts.
  Large file sizes establish maintenance cost, not measured complexity or a
  specific exploit. A broad rewrite would obscure this bounded lifecycle repair.
- **[verification][P2][medium][medium-large effort]** Packaged updater, native
  consent and close/restart/rollback behavior still need isolated installed-app
  checks. Source tests, successful CI and signed build provenance establish
  different properties. Existing opt-in update behavior remains unchanged; this
  wave neither releases a binary nor claims those GUI lifecycle checks ran.
- **[provenance][P2][medium][medium effort]** Finish reproducible AGE regeneration
  and Liberation font provenance reconciliation; keep key backup/rotation,
  Authenticode and independent rebuild proof separate. Preserve existing asset
  notices and signing material. Source lifecycle repairs cannot retrospectively
  establish asset origin or publisher authentication.
- **[requests][P3][low-medium][medium effort]** Catalogue/global ranking scans
  still scale with the scanned data. Further defer scans and prefer documented
  server support when available. No new endpoint is assumed and no live 429 or
  official-client server-parity proof was performed. Public/homework uncertainty
  across remount and exited-parent worker descendants remain prior open items.
