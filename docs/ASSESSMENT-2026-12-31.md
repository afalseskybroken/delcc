# Assessment follow-up — 31 December 2026

Tiếng Việt: [ASSESSMENT-2026-12-31.vi.md](ASSESSMENT-2026-12-31.vi.md).

January 1 follow-up: [assessment wave 3](ASSESSMENT-2027-01-01.md) repairs
linked-image content loss and the opt-in GDB fixture, and clarifies platform
support. The candidate recorded below predates those repairs and contains R1.

The second supplied assessment examines c570d2f. Its Windows findings were source
inferences, while its Linux checks were executed. This follow-up checks the current
source, fixes the accepted issues and records verification separately from release
publication. The [December 30 report](ASSESSMENT-2026-12-30.md) remains a dated record.

| Claim | Decision and repair | Severity / effort |
| --- | --- | --- |
| S1 Run can start without native approval | Confirmed. Run and compile-only now authorize source execution before any build, temporary files or cache reuse. Run grants both for this process; compile-only never grants Run. Stop cancels a pending prompt, refusal is rate-limited, and a restart forgets approval. | Medium / medium |
| S2 partial Run isolation | Confirmed residual. The native prompt warns that reads and networking remain possible, and that compilers have full permissions. No AppContainer or firewall boundary is claimed. | Low / large for stronger containment |
| S3 releases lag source | Confirmed December 31: v0.3.62a-alpha is still the December 11 release with executable, ZIP and hash only. Prepare exact-source signed artifacts and provenance separately. This wave does not create a public release. | Medium / release work |
| U1 signing shares the build | Confirmed at the audited commit. Separate fresh Linux runner, main-only environment, pinned actions, one integrity-checked native signer from the lock, no application dependency installation or build, and secret scoped to signing. A missing key fails. | Low / medium |
| U2 invisible install failure | Confirmed. Check destination write access before downloading, record an incomplete install before helper launch, and restore a visible Settings state next startup. Automatic checks preserve that message until manual retry. Successful replacement removes the marker. | Low / medium |
| S6 center placeholder can damage profile markup | Confirmed cosmetic defect. Links, image forms and embeds containing a center placeholder remain escaped; generated attributes never receive restored block tags. A regression covers each form. This is not evidence of executable injection. | Info / small |
| S9 approvals outside Windows | Confirmed. Toolchain changes, source execution and update preference changes refuse when native approval is unavailable. Explicit native test fixtures authorize only their own instances. Linux still builds and exercises fixtures. | Info / small |
| U3 fixture uses release key | Confirmed. Replaced with inert MZ-prefixed bytes signed by a disposable key; only the public test key and signature are retained. Tests require rejection under the embedded production key. The old inert fixture in Git history does not justify claiming key compromise. | Info / small |
| U4 page can toggle automatic updates | Confirmed. A native default-No dialog authorizes each actual preference change. Concurrent changes refuse while a decision is pending; refusal preserves settings and staged state. | Info / small |
| S10 automatic remote media | Confirmed disclosed behavior. Added optional Ask before loading remote media in Settings. Statement images and profile media show a host-specific load button, Gravatar uses initials, and profile image sources are removed in an inert template before DOM insertion. The default remains automatic. | Info / medium |

## Verification and boundaries

New tests use production modules and explicit disposable fixtures. They cover consent
scope and cancellation, missing-dialog refusal, unchanged original executable on
rejection, read-only destinations, restart failure state, test/production key
separation, manual updater retry, profile destination handling and deferred media.
Browser tests remain offline and mock IPC; they do not establish a live judge
session, a packaged close event, or a full update between released versions.

The main-only signing environment is branch restricted. That is distinct from a
human required-reviewer gate. Its secret does not enter the build runner. A
compromised permitted main change or signer still belongs to the signing trust
boundary. Key replacement and publisher signing have separate operational steps.

Maintained source version is 0.3.63-alpha, still unreleased. Build evidence,
Minisign update verification, GitHub provenance and Windows Authenticode each
prove different properties; only executed checks receive a result receipt.

## Maintainability decisions

Added six correctness lint rules, expanded incremental frontend formatting, and
introduced a Rust formatting gate for the updater and execution-consent modules.
These changes do not claim that all historical source is formatted. Authorization
logic and updater tests now have focused modules. Larger route/controller
extraction, API runtime schemas, measured coverage and a packaged GUI harness
remain useful follow-up work. Removing working legacy layouts, adding debugger
languages, replacing all HTML templates or implementing AppContainer is a separate
feature or compatibility decision; the audit roadmap does not make these defects.

Historical scores, contributor counts, line counts and bundle sizes describe the
assessor's snapshot. They are not current performance measurements or a security
certification. SQL-injection absence, TLS and shell-argument observations introduce
no new repair in the checked scope. The assessment does not prove a universal
absence of secrets, remote compromises or undiscovered bugs.

## Local receipt

All 18 frontend/build stages and all seven sequential offline Chrome suites pass.
Rust: 104 default tests passed, 16 opt-in excluded; locked native build and
all-target Clippy passed, as did all five independent feature selections. The
explicit eight PDB integrations and 16 producer regressions pass. Infrastructure
checks pass 23/23, including the isolated-signing job check. Production npm
high/critical policy passed with zero low/moderate entries in the fetched report.
The native signer callback API produced a version-bound signature with a disposable
key. That checks its API on Windows, not the Linux signing runner or hosted secret.

The first File I/O smoke timed out on the final Python retry while Chrome suites
ran concurrently. Its unchanged retry passed after the browsers exited. Both
results are retained; no production timeout was increased. This is a scheduling
sensitivity observation, not proof that every machine meets the fixture deadline.

## Hosted source and signed candidate receipt

Implementation 00f6f1b5771c716eea8110003b692351ddc2e88c passed all nine jobs in
[CI 52934357850](https://github.com/afalseskybroken/delcc/actions/runs/52934357850).
[Evidence build 52934357787](https://github.com/afalseskybroken/delcc/actions/runs/52934357787)
passed Windows build, isolated signing and provenance jobs. All 269 recorded
tracked source-file hashes match the Git blobs at that exact commit. The ZIP
contains the identical executable.

- Portable executable: 18,622,464 bytes; SHA256
  088BA2BF1B6328D117AAF83FCE04E206395D67214BB0C39811B611F49F70E872.
- ZIP: 9,207,555 bytes; SHA256
  314FDCB5A49E0350BD47C68246F369EFCE0B79C834D37B1E1F203804861D08F0.
- Detached updater signature verifies with the production embedded public key
  and binds the machine version 0.3.63-alpha. The check ran through the native
  verifier with the actual downloaded bytes.
- GitHub CLI verified provenance for the EXE, ZIP and build-evidence.json while
  enforcing repository, signer workflow, main ref, exact source digest and a
  GitHub-hosted runner.

This is an internal candidate, not a public Release or a claim of Authenticode,
independent reproducibility, or a full packaged-app update lifecycle. Documentation
receipts committed afterward do not change the source identity of this artifact.
