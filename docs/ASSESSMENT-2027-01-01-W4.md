# January 1, 2027 assessment follow-up

*Tiếng Việt: [ASSESSMENT-2027-01-01-W4.vi.md](ASSESSMENT-2027-01-01-W4.vi.md).*

Follow-up: [wave 5](ASSESSMENT-2027-01-01-W5.md) records the actual Linux
fixture failures and repairs three remaining legacy-layout defects. The
earlier local verification below does not establish that failed hosted run.

The new independent assessment reviewed commit
`a75e60e315401480b04e8dba9b02414adbfd93c4`, the source of the published
v0.3.63a-alpha release. This follow-up adjudicates its concrete claims and
separates repairs from accepted boundaries and remaining verification. Current
source advances to **0.3.64-alpha**; that is an unreleased source version. The
existing release bytes and the maintainer's running executable are preserved.
The [release receipt](RELEASE-2027-01-01.md) describes the earlier binary.

## Decisions and repairs

| Claim | Severity / effort | Decision and change |
| --- | --- | --- |
| S1: saved-profile clearing is omitted from logout success | Low security, Medium reliability / Medium | Confirmed. Profile saves now capture a snapshot when called and return their durable result. Authentication waits for the profile listener as well as auth deletion. Legacy logout combines both outcomes; profile deletion and lock changes expose a failed save instead of announcing success. Failure/restart and queued-snapshot fixtures cover the actual modules. |
| Stale problem progress and unnecessary scans | Medium functional / Medium | Confirmed. Ordinary lists request current paged rows; a full catalogue is reserved for an explicit global sort. Cached rows retain server progress, expire after one minute, and are invalidated by submission navigation/completion. Account, session and route fences discard abandoned scans. This reduces request volume; it does not establish the judge's rate limit or close every historical 429 report. |
| S2: zbus advisory | Medium dependency match / Small | Confirmed for the locked Linux graph. zbus and zbus_macros move from 5.19.2 to the compatible 5.19.3 patch. RUSTSEC-2026-0752 describes a D-Bus service deadlock; application reachability was not demonstrated and Windows does not activate this dependency. Fresh RustSec checks are mandatory in PR/main CI and before an evidence build. Maintenance/unsoundness notices remain visible. |
| S4: relative toolchain/GDB paths | Low / Medium | Confirmed. A shared path resolver captures cwd and returns absolute accepted paths before launch. Empty PATH entries are skipped; explicit relative directories remain supported. Overrides are stored as absolute paths and debugger candidates are made absolute before consent/probe. Filesystem-only fixtures exercise path stability without executing candidates. |
| Compiler cache freshness | Low functional / Small | Confirmed for ordinary in-place replacement. Cache identity now includes the resolved executable and its size/creation/modification metadata. A replacement fixture changes the identity while unchanged files keep a hit. This is not a compiler authenticity check and does not track every included header, runtime library or deliberately preserved timestamp. |
| S5: mutable Actions | Low / Small | Confirmed. Remaining checkout/setup actions use full commit revisions, with major-version comments and existing Dependabot coverage. Infrastructure regressions enforce immutable references and required RustSec jobs. Signing stays on its separate runner and environment; no signing key is exposed to application dependency installation or the build job. |
| Empty expected output cannot be scored | Low functional / Small | Confirmed in native judgment and both score counters. The existing Check switch already expresses scoring intent: null means unscored, a string including an empty one means compare. New cases start unscored; explicit blank and absent expectations remain distinct through import/export and deduplication. Trailing-whitespace normalization is retained and all three locale explanations agree. |
| Legacy mixed math | Low / Small | Confirmed. The legacy renderer now merges inline/display matches in source order, preferring a display match when delimiters overlap. Code/pre/kbd exclusions and text-node fallback remain. A browser regression checks inline-before-display-before-inline text, code exclusions and a later false-positive text node. |
| Uncertain public/homework submissions | Medium potential reliability / Medium | Confirmed missing uncertainty handling; actual duplicate server commits remain unverified. Those routes send one POST, validate a positive receipt ID, distinguish ambiguous outcomes and issue no invented receipt read. The solver points to history and requires explicit acknowledgement before resending in the same pane. Contest durable receipt recovery remains separate. This is not an exactly-once guarantee across reloads. |
| Optional worker descendants and unbounded batches | Low trusted-operator lifecycle / Medium | Confirmed. Timeout cleanup now awaits an owned Unix process-group or absolute Windows taskkill tree attempt, and further cases stop if cleanup does not confirm. Jobs cap cases, text/source size and execution budget; temporary cleanup uses finally. A benign two-process timeout fixture covers the supported cleanup path. Windows descendants whose parent already exited remain a limitation. |
| No umbrella local gate entry point | Maintainability / Small | Confirmed. `npm run check` serializes frontend, build, seven browser suites and npm advisory gates; `npm run check:native` also runs RustSec/build/test/Clippy. Nonzero statuses stop subsequent work and propagate. The platform/toolchain/feature matrix and explicitly ignored native smokes remain separate CI coverage; a local umbrella pass is not a substitute for those jobs. |
| Stale release verification language | Info / Small | Confirmed in the audited snapshot and already repaired by published documentation commit 5c58fb3. Both language editions identify v0.3.63a-alpha, its exact source and verification limits. Older same-version internal candidates require a manual download to obtain the released bytes; source CI alone never upgrades an old executable. |

## Verification and evidence limits

Self-review also covered older persisted approvals: relative override/debugger
grants are no longer reused after restart because their original cwd is unknown.
The next manual override use requires confirmation of its absolute path. Absolute
approvals and remembered refusals are retained. A reload regression covers both
the old flat registry and the current document. Legacy case editing now has an
explicit output-check toggle as well, so users can return a case to unscored.

New checks cover durable-storage failures, restart behavior, serialized snapshots,
public/homework ambiguous responses, null/empty expectation preservation, absolute
paths, compiler replacement, progress refresh, ordered math, resend acknowledgement,
worker timeout descendants and immutable/gated CI configuration. They are wired
into existing shared, infrastructure, browser and Rust suites. The current run's
exact command receipts are maintained alongside the private workspace audit.
Hosted CI must be checked at the published source commit; historical runs below
are not evidence for later changes.

A fresh captured RustSec database at
`ed81e34d4f13e39c65491e87248f5ce52b3c8e2a` reports **zero vulnerabilities**
after the compatible zbus update. Five unmaintained notices remain (chrono,
proc-macro-error, zbus_names, zvariant, zvariant_derive), plus the existing
glib 0.18.5 unsoundness notice. These are retained upstream maintenance work,
not six demonstrated application exploits.

The earlier release-documentation-only CI 53114243826 passed at 5c58fb3. The
released binary's signature, constrained GitHub provenance and public download
round trip remain tied to a75e60e and build 53014322994. No new binary release,
independent reproducibility proof, packaged update lifecycle, live API/server
parity or comprehensive security clearance is claimed by this document.

## Remaining branches

Local verification on Windows used Node 24.14 and Rust 1.100: the nineteen-command
frontend battery passed (Markdown 33, session 29, shared 52 after the final positive
receipt control, frontend 53, infrastructure 28, legacy 10, settings 7, graph 14).
All seven offline browser suites passed, including 19 workspace regressions.
Default Rust tests passed 109 with 16 opt-in tests excluded from that command;
locked build and all-target Clippy passed. Explicit producer 16, PDB 8, GDB,
Python/C++ File I/O, restricted-environment and idle/active shutdown fixtures
passed separately, as did all five independent Windows feature checks. The
umbrella check's own failure-status control passed. These local tool versions
do not establish the hosted minimum-toolchain or Linux results.

- **[S3][design][medium if used for hostile source][large effort] Execution
  isolation.** Run still permits file reads and network access; compilers and
  debuggers retain user permissions. Keep the native consent and current
  disclosures. A stronger backend needs explicit filesystem/network policies
  for all three phases, then negative tests using synthetic files and loopback
  listeners in an isolated VM/profile. Per-process grants remain the disclosed
  design; an eventual revoke control must coordinate with active jobs/prompts.
- **[worker][platform][low][medium effort] Windows orphan ownership.** The new
  timeout fixture proves cleanup of its still-live parent and child. A parent
  that exits before cleanup can defeat taskkill's tree discovery. Robust cleanup
  needs a native suspended launch plus kill-on-close Job Object, or another
  backend with equivalent lifetime ownership. Do not advertise the optional
  Node worker as a sandbox or treat the timeout fixture as proof for detached
  children, crashes, or arbitrary malicious process behavior.
- **[verification][medium][medium-large effort] Packaged update and native GUI.**
  Exercise opt-in, stage, normal exit, helper replacement, restart, rollback
  and displayed failure with two isolated portable installations. Drive real
  native dialogs/close events on a dedicated desktop or VM; keep the active
  maintainer copy untouched. Repeat claimed platform behavior separately.
  Browser fixtures, unit tests, update signatures and provenance each support
  narrower conclusions and do not close this lifecycle branch.
- **[dependencies][maintenance][medium][medium-large effort] Linux stack.**
  Review the five maintenance notices and glib VariantStrIter unsoundness
  through their actual dependency routes. Coordinate a compatible GTK/WebKit/
  Tauri upgrade with supported Rust/platform requirements and retained notices,
  then repeat locked Linux builds, native fixtures and single-instance behavior.
  The zbus patch closes the advisory match identified here; it does not justify
  a broad unsupported framework upgrade or a claim that glib is unreachable.
- **[maintainability][medium][large incremental effort] Controllers and schemas.**
  Extract route/cache ownership, compiler strategies and case I/O in reviewable
  steps; the new path module is one such extraction. Introduce unknown-to-typed
  API projection at bounded ingress using real captured synthetic envelopes,
  including malformed/partial cases. Preserve contract-verified query behavior,
  session ownership, all three layouts and browser regressions. Measure coverage
  before assigning percentages; line counts and passing check counts do not
  quantify branch coverage or architectural complexity.
- **[vendor][provenance][medium maintenance][medium effort] AGE and fonts.**
  The maintained AGE patch remains incomplete for current in-tree changes;
  produce a complete import/patch/build/scoping recipe with byte comparisons
  against the pinned upstream revision. Liberation's package font metadata and
  supplied notice still refer to different eras. Retain that discrepancy and
  obtain a known-provenance replacement plus matching notice, rather than
  declaring either legal compliance or a violation from metadata alone.
- **[privacy][documented][info][small-medium effort] Browser development and
  media.** Plain browser mode stores credentials unencrypted in that browser
  profile; native secure-store failure does not authorize plaintext fallback.
  Use synthetic/test accounts for frontend development. Manual remote-media
  loading remains optional and off by default, so automatic public images can
  disclose request metadata to their hosts. Onboarding now foregrounds these
  boundaries; a future first-run choice should preserve explicit user settings.
- **[release operations][info][variable effort] Key and publisher governance.**
  Preserve the separate signing environment, private protected key and opt-in
  updater. An independent protected backup, rotation plan, optional second
  reviewer and Authenticode are operational work. Publisher signing and
  independent reproducible builds remain different assurances from an updater
  signature and GitHub provenance. This source-only audit push does not silently
  replace v0.3.63a-alpha assets or promote a new binary on the maintainer's box.

The assessor's scores are subjective. Its source/check counts describe a75e60e;
its offline runs and queried hosted jobs correctly do not claim Windows GUI,
live judge authorization, a historical secret clearance or release execution.
