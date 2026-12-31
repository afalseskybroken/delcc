# Repository assessment adjudication — 30 December 2026

Historical December 30 receipt. Current follow-up: [31 December / 31-12](ASSESSMENT-2026-12-31.md).

Tiếng Việt: [ASSESSMENT-2026-12-30.vi.md](ASSESSMENT-2026-12-30.vi.md).

The maintainer supplied an assessment of main at `c7a8e05`. This repair starts
at `c407fe7`, including the later UI parity and simulated File I/O work. Counts
and scores in the assessment describe its earlier Linux checkout, not a tested
Windows release. The assessment's security inferences are not reproduced exploits.

| Claim | Adjudication and action | Priority / effort |
| --- | --- | --- |
| Default source build uses the old UI | Confirmed. Native, browser and error fallbacks now select tmath. Explicit legacy layouts remain available. | Medium / small |
| Profile links do nothing | Confirmed handler gap. Added destination preview, copy, disposal and native approval for profile-supplied HTTPS addresses. | Medium / small |
| Oversized files and historical comments | Confirmed debt. Extracted profile content/links and update behavior; moved native regression suites into separate files without renaming test modules. Touched comments retain reasons instead of edit history. More route extraction remains. | Low / medium |
| Roughly 188 any annotations | Revision-dependent count, valid underlying debt. New update/link code has explicit types; typed DOMPurify callbacks replace loose types in the extracted profile content. Complete API runtime schemas remain separate work. | Low / large |
| No lint, format or dependency automation | Confirmed. Added ESLint, incremental Prettier, rustfmt configuration, Dependabot and scheduled dependency checks. | Low / medium |
| Internal Monaco parser import | Confirmed. Statements now depend directly on typed marked; existing math, sanitization and sample behavior is regression checked. | Low / small |
| Unused locals | Confirmed nine diagnostics at the newer source. Removed them and enabled noUnusedLocals. | Low / small |
| S1 unrestricted debugger invocation | Confirmed independently of debugger executable approval. Added native source-execution approval before every session's compilation. | Medium / medium |
| S2 Run restriction wording and environment | Confirmed partial restrictions. Product text explicitly permits reads/network; the restricted Windows child inherits only runtime/path variables. Compiler/debugger remain unrestricted. AppContainer is not claimed. | Medium / medium |
| S3 unsigned releases and provenance | Confirmed. Provenance defaults on; portable update signing is provisioned in a main-only environment. Authenticode and independent reproducibility remain unperformed. | Medium / medium |
| S4 Vite development advisory | Confirmed locked version; patched to 6.4.6 and added critical development dependency checks. Full npm audit reported zero findings after the update. | Low / small |
| S5 Rust advisory matches | Used actual cargo-audit instead of the assessment's custom matcher. Updated compatible vulnerable, unsound and yanked dependencies; remaining maintenance/platform notices stay disclosed. | Low / small |
| S6 Markdown changes generated attributes | Confirmed. Generated links, images and embeds are shelved before later replacements. The reported input and nested malformed forms have regressions. | Low / medium |
| S7 automatic proxy defeats pinned image destination | Confirmed. Image client now disables system proxies; proxy-only networks may lose remote-image loading. | Low / small |
| S8 normalized public-site path still accepted | Confirmed. Public HTML reads now require normalized /user/ paths; encoded traversal and other routes are tested. | Low / small |
| S9 weaker non-Windows guards | Confirmed documented development support. Production debugging now refuses without native source approval. Linux build/tests remain useful; they do not establish Windows-equivalent runtime isolation. | Informational / medium |
| S10 remote media requests | Confirmed disclosed existing behavior. Kept established media functionality; click-to-load is an optional future feature, not silently applied as a mandatory audit fix. | Informational / medium |
| S11 vault iterations | Confirmed. New records use 600,000 iterations; old bounded records remain readable using their recorded work factor. | Low / small |
| Missing React and Phosphor notices | Confirmed. Added both and Marked, with upstream license texts and a Vietnamese notice. | Low / small |
| Documentation/default/network drift | Confirmed. Refreshed current build and architecture wording, network disclosures and bilingual update procedures. Historical audit receipts retain their dates. | Low / medium |
| No packaged-app E2E, coverage, live-server proof | Confirmed limits. New offline browser tests exercise actual link/update modules; this does not claim a real signed desktop update, live-account writes, or measured whole-repo coverage. | Informational / large |

## Automatic updates

The new Settings control is opt-in and persists natively. Startup and periodic
checks prepare only bounded Windows x64 executable downloads from this repo's
GitHub Releases. Content and version both require a valid signature under the
embedded public key. A helper copied from the running app re-verifies and installs after normal exit, preserves a
rollback copy and never restarts an active session. Opt-out prevents installation.
See [AUTOMATIC-UPDATES.md](AUTOMATIC-UPDATES.md) for operation and release assets.

The private signing key stays outside source. With maintainer approval, the
GitHub Actions secret was provisioned in the `updater-signing` environment,
restricted to the `main` branch. Unsigned builds cannot be offered as automatic updates.

## Deliberately retained work

- Extract remaining route controllers and runner/compiler responsibilities in
  behavior-preserving increments. Removing working legacy layouts needs a separate
  product decision; their continued compilation is currently intentional.
- Introduce runtime schemas at individual API boundaries and migrate remaining
  any annotations with real payload fixtures, rather than globally casting unknown
  values or hiding warnings.
- Add packaged desktop GUI coverage and coverage measurement. Offline Chrome
  fixtures exercise DOM behavior and mocked IPC; they do not prove dialogs,
  executable replacement, macOS behavior or live judge compatibility.
- Optional click-to-load media, AppContainer, Linux secret storage and new
  debugger languages remain feature work, with their own scope and platform tests.
- Commercial publisher signing, independent rebuild evidence and maintainer
  signing-key backup remain operational work. Update signatures and
  default provenance do not imply those proofs.

## Local validation receipt

The final Windows pass completed all 17 frontend stages, a fresh Vite production
build and asset closure, and all seven offline Chrome suites. Rust default tests
passed 99 with 15 opt-in tests excluded; eight PDB integration tests, Python/C++
File I/O, restricted-child environment filtering and native consent cancellation
were then selected explicitly and passed. The environment smoke checks a synthetic
secret is absent in the child, SYSTEMROOT remains, and the parent is unchanged.
Locked native build, all-target Clippy with warnings denied, all five independent
Windows feature selections, 16 Python producer cases and 21 infrastructure tests
also passed. This is local Windows evidence; hosted Rust 1.90/Linux results are
recorded separately after publication.

Self-review found that the initial test-file extraction removed indentation inside
embedded Python sources. Restored those fixtures byte-for-byte from their original
module bodies before the successful integration runs. Ordinary unit-test success
alone did not establish that the ignored production fixtures were executable.

The resumed self-review also repaired stale updater status/configuration replies,
multiline Markdown label handling and lost emphasis in link labels. Signed fixture
bytes are preserved across Git checkout platforms. The tools fixture prebundles
its lazy dependencies to prevent Vite from reloading away mounted test state.
The six update lifecycle regressions, 29 Markdown checks and all 17 frontend
stages pass. Offline browser coverage includes statement, profile/update settings,
editor, boot/rankings, Workspace, tools and Mermaid; packaged-native update and
live-server behavior have separate proof scopes.

Final cargo-audit has no vulnerability entries or yanked notices. It retains
maintenance notices for chrono 0.4.45, proc-macro-error 1.0.4, zbus_names 4.3.5,
zvariant 5.15.2 and zvariant_derive 5.15.1, plus the glib 0.18.5 unsoundness notice
through Linux GTK. Updating those requires compatible upstream dependency
migrations; the Windows target does not use glib. These notices remain visible.

## Other claims and limits

The technology and feature inventory mostly describes the older source correctly.
Its light/dark-only description predates custom background, accent and motion
preferences. Submission recovery, permission-aware history and File I/O behavior
also need the later source and its regression evidence. Build sizes and source-line
counts vary by revision, layout, toolchain and compression; they are observations,
not optimization targets or proof of a performance problem. No profiling result
was supplied for the paging-cost concern. Existing bounded scans and completeness
reporting remain; request-rate work needs live, controlled traffic evidence.

One main contributor and AI-assisted implementation are project governance facts,
not defects fixable by a source edit. Numeric scorecards and the practice-use
recommendation are the assessor's judgments. This review does not turn them into
security certification or claim that passing mocked tests proves live server
compatibility. The original reported Linux test counts remain that assessment's
receipts; fresh checks here are recorded separately.

The initial hosted Dependabot run attempted TypeScript 7 against the installed
typescript-eslint peer range and failed resolution. It also proposed unrelated
major tool/runtime upgrades. Routine npm/Cargo version updates now exclude major
migrations, and React/ReactDOM plus their types share a compatibility group.
Major migrations remain a deliberate review task; dependency-health checks still
report the locked graph. Existing bot proposals are not automatically merged.

Hosted implementation receipt: commit `776c2a3bbe63c24415123f7a2215af49f6be9321`
passed all nine CI jobs in
[run 52761360870](https://github.com/afalseskybroken/delcc/actions/runs/52761360870).
That includes Rust 1.90 on Windows/Linux, the independent Windows feature matrix,
all browser suites and the explicit production-I/O checks. Later documentation or
automation changes require their own exact-head receipt; this run identifies the
implementation it actually tested.

The dependency automation follow-up `c570d2f` passed [all nine CI jobs](https://github.com/afalseskybroken/delcc/actions/runs/52763410219)
and all four Dependabot runs. This receipt predates the test launcher and signing workflow changes.

The claims about minimal permissions, no database, locked dependencies, profile
storage and disclosed network destinations are descriptive. No contrary finding
was identified in the touched scope. Assertions about all history having no secrets,
every released executable matching source, or no possible telemetry require their
own bounded evidence; this repair makes no universal negative claim. Judge
organizer permission, version-header compatibility, license choice and the
absence of a server terms page are not newly adjudicated legal or policy facts.

Replacing all HTML templates, deleting two layouts, adding Java/JavaScript
debuggers, shipping AppContainer, changing platform targets and enabling
click-to-load media are roadmap suggestions. They have not been relabeled as
confirmed functional bugs or silently included in this wave.
