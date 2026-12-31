# Assessment wave 3 — January 1, 2027

Tiếng Việt: [ASSESSMENT-2027-01-01.vi.md](ASSESSMENT-2027-01-01.vi.md).

The supplied third assessment reviews `d3e2237`, whose runtime code matches
`00f6f1b`. Its tests ran on Linux; it expressly did not exercise Windows, the
live judge or the candidate executable. This response distinguishes newly
reproduced defects, intentional approval policy and larger follow-up work.

| Claim | Adjudication | Severity / effort / fix vector |
| --- | --- | --- |
| R1 linked images disappear | Confirmed with both supplied Markdown and HTML forms. A generated image placeholder survived inside a later generated link. Expand previously shelved fragments before storing their parent; reject fragments in URL and image-label positions. Preserve center guards and attribute isolation. | Low / small / renderer and content-preservation tests |
| R2 GDB smoke fails | Confirmed fixture gap: the compiler override does not approve its sibling debugger. The fixture must approve that exact sibling in its fresh test-owned registry. Both native CI jobs now run real GDB with a three-minute deadline. Production authorization is unchanged. | Info / small / fixture and CI |
| R3 README omits platform limits | Confirmed. Both READMEs now state that production Run, compile/syntax checking, debug and toolchain registration require the Windows native approval host. Linux internal test grants do not imply production approval. Keep other build targets because the judge UI and offline tools remain useful. | Info / small / bilingual documentation |
| S3 release lag | Confirmed operational gap. The most recent published prerelease is `v0.3.62a-alpha`, December 11, 2026, with EXE, ZIP and hash, but no detached update signature. A source push does not update those assets. | Medium / release operation / separately requested signed publication |
| S2 restricted Run permits reads/network | Confirmed, already documented. Restricted Run limits writes and privileges but supplies neither an AppContainer nor a network boundary. Compilers and debuggers run with the user's rights. | Low / large / separately designed stronger containment |
| S1 residual session-wide Run approval | Intentional accepted policy. The native question explicitly grants Run and Compile until app exit; compile-only approval does not grant Run. Debug execution separately requests approval for each session. Content-bound approval would be a product change. | Info / product decision / no silent policy change |
| W3-EOL fresh Windows format failure | Newly reproduced during this response. Git's `core.autocrlf=true` checkout turned formatter-covered source into CRLF. Pin LF for TypeScript, TSX, MJS and Rust; preserve vendored byte rules and signed fixtures. A temporary real Git index/checkout test checks both source and signed bytes. | Info / small / attributes and infrastructure regression |

## Fix details and boundaries

R1 keeps valid badge content when a link also contains text or more than one
image. Every stored fragment has earlier fragments expanded, so final restoration
needs only one pass. A placeholder is accepted in a link's content but refused
in an attribute-bearing capture. New unit cases check image counts, label text,
headings, centered content, sentinel absence and malformed generated attributes.
The browser fixture checks that both original reproductions retain their links
and images through sanitization and the native asset bridge without external
browser requests. DOMPurify remains the final markup gate.

R2 uses an explicit compiler and its matching sibling GDB. Approval is written
only to that fixture's new in-memory state, without a persisted registry. CI
must fail if the debugger, compiler or regression is absent; the step has an
outer timeout and no allowed-failure path. This restores coverage for startup,
stepping, nonzero program exit and Stop. It does not test actual GUI approval
delivery, approve arbitrary PATH candidates, or weaken a production refusal.

R3 retains Linux and macOS bundle configuration and documents the narrower
production execution support directly next to setup instructions. Windows
Run/compile grants and debug approval have different lifetimes; neither
implies strong code isolation. Download guidance now distinguishes the
detached updater signature from Authenticode, which remains unconfigured.
The source version is still unreleased `0.3.63-alpha`; the previous internal
candidate remains tied to `00f6f1b` and contains R1. Rebuild it before any
future public release instead of relabelling its evidence.

W3-EOL records the missing fresh-checkout contract rather than reformatting
unrelated application logic. The test enables `core.autocrlf=true`, stages LF
fixture source and signed-file paths, checks out the temporary index into
a fresh directory, and compares actual bytes. Removing the source rules
must reproduce CRLF while preserving signed bytes. Source uses LF, the
existing vendored directory retains its upstream-byte exception, and signed
fixtures keep `-text`. No global Git setting or private signing material is
changed. This closes the observed Windows formatting failure while keeping
Linux formatting and signature verification meaningful.

## Earlier claims and audit corrections

The earlier S1/S9, U1–U4, S6 and optional S10 closures remain supported by
the current source and their regression gates: native fail-closed consent,
separate signing runner, visible persistent install failure, disposable-key
fixture, default-No preference changes, center guards and deferred remote
media. Remote-media confirmation remains optional and disabled by default.
Signing-environment branch restrictions are not a required-reviewer gate.
No new network destination, application dependency or approval bypass is
introduced by this wave.

The renderer regression originated in `776c2a3`, not `c570d2f`. The latter
changes Dependabot configuration and documents only; the bad renderer was
already in its parent. The third assessment correctly reproduces R1 but
attributes its introduction to the wrong commit. The report's Linux check
counts and 120,000-input experiment remain assessor-reported unless separately
repeated. Its numeric scores, source sizes and contributor counts are snapshot
judgments, not security guarantees or current binary measurements. The verified
December 31 candidate is 18,622,464 bytes, rather than the report's stated 13 MB.

GitHub's stable `releases/latest` pointer currently selects `v0.3.58a-alpha`,
November 12. The actual newest publication is the December 11 prerelease.
The updater already uses the releases list, so this metadata distinction
does not require changing its feed or the release's visibility.

## Open work

The packaged Windows updater lifecycle, independent reproducibility,
Authenticode, independent key backup/rotation and a future signing reviewer
remain operational work. Stronger containment, runtime API schemas, measured
coverage, incremental controller/compiler extraction and additional debugger
languages remain scoped engineering work. Retiring layouts or moving approval
to individual code revisions requires an explicit compatibility/product decision.
Controlled live judge evidence is still needed for historical 429 and full
parity claims. None of these are proved by offline fixture success.

## Local verification

All 18 frontend/build gates and seven sequential offline Chrome suites passed.
The renderer suite passes 33 checks; infrastructure passes 25. Both original
linked-image examples retain their content through sanitization/native loading,
with no direct browser request to either image host. A separate deterministic
120,000-input local grammar sweep passes four structure properties, with
detectable negative controls for each. This is bounded generated-input evidence,
not proof for every Markdown string or browser behavior.

The initial private grammar harness had escape errors; a corrected harness also
rejected safe event-handler text inside a quoted alt value. Both intermediate
logs were retained. The final check excludes quoted attribute values before
testing attribute names and validates its four negative controls. The shipped
unit/browser regressions passed independently throughout.

Windows locked build, 104 default Rust tests (16 opt-in excluded), all-target
Clippy and five independent feature configurations passed. The unchanged old
GDB fixture first failed with the reported native-consent error; its corrected
rerun passed real startup, step, exit 7 and Stop. Eight explicit PDB integrations,
all four isolated idle/active GDB/PDB shutdown cases, Python/C++ File I/O,
restricted environment and 16 producer regressions passed. Interactive native
dialog tests were not run in this unattended wave.

The initial checkout regression reused unchanged working files. Final review
strengthened it to use fresh output directories and a rule-removal negative
control. Existing clones may retain old CRLF bytes until the formatter rewrites
covered files; a clean Git status alone does not prove formatting.

Fresh npm production and full reports contain no advisories. RustSec reports
zero vulnerabilities, with five maintenance notices and the existing
`RUSTSEC-2024-0429` unsoundness notice still visible. Ten edited public documents
passed 57 local link checks. No dependency or lockfile changed.

Hosted checks and the publication receipt are recorded after the exact commit
is available; local Windows success does not establish the hosted Linux or
minimum-toolchain results.
