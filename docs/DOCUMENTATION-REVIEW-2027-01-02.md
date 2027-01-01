# Outgoing documentation review — January 2, 2027

*Tiếng Việt: [DOCUMENTATION-REVIEW-2027-01-02.vi.md](DOCUMENTATION-REVIEW-2027-01-02.vi.md).*

The maintainer requested a review of repository-facing documentation and its
Vietnamese translations, particularly [SUCCESSION.md](SUCCESSION.md). This
continues the [submission-uncertainty repair](ASSESSMENT-2027-01-01-UNCERTAINTY.md),
based on published `3b816509b843a382243aa25505fb560e5d15f4ff`. The documentation
review compares operational claims with source, manifests, scripts, workflows
and dated evidence. It is not a new live-judge, legal or installed-GUI audit.
The verified application repair is recorded in commit
`6a42dd39180d8281afcb3d9c89c3779f33702d34`; documentation and probe retirement
are a separate follow-up.

The reviewed source remains **0.3.64-alpha, unreleased**. The separately verified
prerelease is **v0.3.63a-alpha**; see its
[release receipt](RELEASE-2027-01-01.md). Updating source or prose does not change
an existing executable. This review does not replace a local binary or publish
a new Release.

## Adjudication method

Current instructions must describe current source. A historical observation
retains its date and proof limits, even after a later repair. A translation
must preserve operative conditions, limits, identifiers and evidence status; a
shorter summary is not an equivalent twin when it omits those details. The
English instructions were corrected where needed before translating them.
The existing license, project identity, maintainer-decision rules and approved
compatibility-header policy remain unchanged.

The public routes to the current guidance are [README](../README.md),
[CONTRIBUTING](../CONTRIBUTING.md), [AGENTS](../AGENTS.md),
[ARCHITECTURE](ARCHITECTURE.md), [BUILDING](BUILDING.md),
[SECURITY](SECURITY.md), [SUCCESSION](SUCCESSION.md),
[PUBLISH](PUBLISH.md) and the [audit index](AUDITS.md). Private ledgers,
credentials and signing material are not prerequisites for understanding the
public source. Actual release authority and protected keys remain separate
operational requirements.

## Findings and fix vectors

| ID | Adjudication | Severity / priority / effort |
| --- | --- | --- |
| DOC-1 | Handoff guarantees and substantive Vietnamese omissions accepted; revised together. | Low–Medium contributor reliability / P2 / Medium |
| DOC-2 | Duplicated gates and incomplete release sequencing accepted; aligned with executable entry points. | Medium verification/release reliability / P2 / Small–Medium |
| DOC-3 | Architecture and storage descriptions omitted operative platform distinctions; accepted. | Medium documentation accuracy / P2 / Small |
| DOC-4 | README behavior, API-contract wording and timeless server-policy inferences drifted; accepted. | Low–Medium accuracy / P2 / Small |
| DOC-5 | Historical navigation and Vietnamese audit coverage omitted material evidence; equivalent coverage restored. | Medium evidence usability / P2 / Medium |
| DOC-6 | Third-party notice and historical assessment translations omit material detail; faithful coverage restored. | Low documentation completeness/transparency / P3 / Small–Medium |
| DOC-7 / DOC-E2E | Historical direct-HTTP E2E guide overstated safety and parity; obsolete implementation retired. | Medium verification/operational guidance / P2 / Small |
| DOC-8 | Undated design/probe claims, proposed security guarantees and retired/private links drifted; corrected and scoped. | Medium security-claim accuracy / P2 / Small–Medium |
| DOC-9 | Updater and publication guidance omitted operative platform, signing and account-isolation conditions. | Medium release reliability / P2 / Small–Medium |
| DOC-10 | Testcase import wording omitted partial row acceptance; corrected to match the implementation. | Low user documentation accuracy / P3 / Small |
| DOC-11 | Worker instructions omitted operative judging/toolchain limits; clarified without changing execution. | Low operational documentation accuracy / P3 / Small |

**DOC-1** `[accepted][documentation-repaired]`. SUCCESSION presented the handoff
as complete and described older layouts as equivalent fallbacks. Its Vietnamese
twin contained substantial mistranslations; CONTRIBUTING's Vietnamese twin
omitted the release procedure. Rewrite both English guides around actual layouts,
public evidence and explicit proof boundaries, then retranslate both twins in
full. Preserve all seven version carriers, three locales, the doctrine and
private/public separation. Explain that cloning source does not transfer release
permissions, signing authority or credentials.

**DOC-2** `[accepted][documentation-repaired]`. The manual contribution battery
had drifted from the local runner, and the handoff placed version selection after
final checks. Use `npm run check` and `npm run check:native` as the executable
entry points; document Rustfmt, real advisory statuses, locked native checks and
the separate platform, feature and ignored-smoke gates. Select/version source
before final verification. Require matching executable, archive, hashes, detached
signature and evidence, while distinguishing workflow artifacts from a published
Release and each type of signing or provenance proof.

**DOC-3** `[accepted][documentation-repaired]`. Architecture and build prose
conflated WebView storage with native protected app data and omitted the new
warning-store boundary. Describe immutable, source-bearing contest recovery
separately from bounded public/homework uncertainty metadata and its dedicated
native commands. Preserve the deliberate platform backend and refusal after
native bridge loss; do not imply DPAPI exists on all platforms. Align Vietnamese
with the same consent-host, capacity, privacy and restart limits. An installer
target in configuration is not an executed installation test.

**DOC-4** `[accepted][documentation-repaired]`. README still said the app was
intentionally unthemed, promised universally translated errors and obscured
documented writes through read-only-contract wording. Describe actual background,
accent, theme and animation controls and the remaining English diagnostics.
Restore missing Vietnamese default-layout, updater and audit sections. Describe
compatibility-version selection and retained fallback accurately. Historical
version-gating or absent-policy observations do not establish permission, current
behavior on every route or exemption from server policy; remove those inferences
without changing request behavior.

**DOC-5** `[accepted][documentation-repaired]`. Audit navigation must keep
dated findings distinguishable from current defects and link superseding
repairs. The Vietnamese audit index omitted historical tables and standing
disclosures; the older fixes twin omitted its finding-ID table. Restore all
17 historical audit rows and 95 repair-ledger rows with matching identifiers,
severity, effort and implementation status. Keep
original test failures, later repairs and proof limits visible. Local link and
language checks can verify references and alignment; they cannot retrospectively
turn a historical audit into a new runtime result.

**DOC-6** `[accepted][documentation-repaired]`. The Vietnamese third-party
notice was a short summary of a substantially larger English component, font
and licensing/provenance inventory. A historical assessment translation also
dropped finding identifiers and material detail. Restore faithful Vietnamese
coverage from the corrected or explicitly dated English sources, preserving
literal license notices, technical names, links and evidence qualifications.
Retain the full MIT quote unchanged across both languages. Check provenance
claims against available source metadata, retaining unresolved exact-font
questions below. Translation does not relicense dependencies or establish an
independent legal review of their terms.

**DOC-7 / DOC-E2E** `[accepted][retired][locally-verified]`. The historical guide
described a safe IPC trace, while the old script used direct HTTP, authenticated
and could join contests by default, use obsolete payloads or report success
without terminal judging. Replace the implementation with a same-path diagnostic
that imports only `sys` and exits 2 before configuration or network access. Four
invocations, including old mutating flags and a missing configuration, returned
that diagnostic/status. Remove the obsolete example, preserve ignored user
configurations and Git history, and document retirement in both languages. No
replacement live runner is claimed.

**DOC-8** `[accepted][documentation-repaired]`. Old design and probe sheets
used undated present-tense counts or proposed mechanisms as though they described
the current implementation. Label their scope, correct the vault's current
600,000-iteration write policy and remove unvalidated hardware-only guarantees
from the unimplemented passkeys design. The October 24 audit also retained
links to private tools and retired tests; represent unavailable references as
historical paths rather than misleading clickable current targets. Preserve
the original findings and line references without repointing them to unrelated
modern code. No new Windows Hello implementation follows from editing a design.

**DOC-9** `[accepted][documentation-repaired]`. The updater guide omitted
its Windows x64 support boundary and operational download restrictions; its
manual signing example could bind current bytes to a stale literal version.
Describe platform support, permitted hosts, byte/time bounds and manual-download
limitations from source. Read the version from the exact release checkout
when signing its staged bytes. Publication guidance must keep credentials
scoped to the intended owner, respect explicitly authorized direct-main work,
and require non-force publication and exact-source hosted evidence without
changing the user's global account.

**DOC-10** `[accepted][documentation-repaired]`. The testcase guide said invalid
field types were rejected without distinguishing an invalid envelope from
invalid rows inside an otherwise usable import. Describe `importCasePool()`
accurately in both languages: an invalid envelope is rejected; invalid,
duplicate and over-capacity rows are skipped while valid rows can still be
added. Preserve append behavior, the 40-case cap and the distinction between
unknown, deliberately empty and nonempty expected output. This corrects user
expectations without changing saved cases or import behavior.

**DOC-11** `[accepted][documentation-repaired]`. Worker documentation
underdescribed the actual compilation flags, verdict distinctions and
normalization applied by its comparison mode. Align both languages with
the orchestration source: compiler command labels are not captured compiler
versions; exact comparison normalizes its documented whitespace; compile
errors and execution failures remain distinct. Preserve time/output/byte
bounds and the fact that jobs retain user permissions and network access.
A timeout cleanup cannot roll back external writes made before termination.
No worker implementation or containment promise changed in this review.

## Open review branches

**ASSET-JETBRAINS** `[open][Medium:provenance][P2][effort:small–medium]`. The
three AGE JetBrainsMono files identify themselves as version 2.211 and name
OFL 1.1 in their embedded metadata. They lack adjacent complete license text;
their exact upstream release-byte provenance remains unestablished. Bind all
three hashes, version and copyright notices to an attributable upstream
distribution, then preserve the applicable full notice beside the distributed
bytes. AGE's MIT notice is insufficient evidence for the fonts. Embedded
metadata narrows identity; it does not independently authenticate an upstream
release or establish a legal conclusion about permitted use.

**ASSET-LIBERATION** `[open][Medium:provenance][P2][effort:medium]`. The notice
already disclosed Liberation version 1.05 binary metadata from one era and supplied
license attribution from another, but asserted a covering licensing chain
without exact-binary evidence. Both languages now preserve the mismatch
and leave its resolution open. Bind the bundled hash to its upstream
distribution/license, or review a documented replacement. Local equality
with a dependency package proves which bytes were copied; it cannot by
itself establish upstream provenance or close the notice mismatch.

**DOC-OPEN-1** `[open][Medium:verification][P2][effort:medium]`. A future supported
live E2E runner remains separate work after the obsolete tool's retirement. It needs
current request/header/payload validation, independent consent for every class
of mutation, bounded polling and truthful nonterminal/error exit statuses.
Keep credentials and response output private. Existing app tests use their own
offline fixtures; do not silently replace those gates with a future runner or
use the retired script's historical successful exit as evidence of a judged
submission.

**DOC-OPEN-2** `[open][Low:maintenance][P3][effort:small–medium]`. Keep English
and Vietnamese updates paired after this wave. Review changed conditions and
exceptions clause by clause, with stable executable identifiers and explicit
dates for observations. Relative-link checks should continue to distinguish
real repository targets from optional private or retired material. Such checks
cannot detect every semantic mistranslation or unsupported security promise.
Future substantive handoff, release and network changes still need a source
and evidence review, even when a link checker passes.

**DOC-OPEN-3** `[open][severity:scope-dependent][P2][effort:varies]`. Retain the
existing platform/restart, packaged updater/GUI, hostile-code containment,
dependency-maintenance, cross-process, signing/reproducibility and live-parity
boundaries. This prose review supplies no new execution proof for them. The
[uncertainty assessment](ASSESSMENT-2027-01-01-UNCERTAINTY.md) records its own
remaining manager, integration and localization work. Keep those branches
individually scoped; neither rewritten instructions nor a passing local suite
establish that every repository issue or translated sentence is correct.

## Verification and publication status

The final local `npm run check` completed with exit 0 in **633.98 seconds**:
70 shared, 53 frontend, 28 infrastructure, 32 legacy, 7 settings and 14 graph
checks; Vite and asset closure (106 files / 237 references); all seven
sequential offline browser suites, including Workspace 20/20; and both npm
advisory checks with zero vulnerabilities. The earlier 720.91-second run
predated the final Unicode regression and is preserved as earlier evidence,
not substituted for this final 70-test result.

Locked native build, tests (**111 passed / 16 ignored**) and strict all-target
Clippy passed. RustSec returned exit 0; maintenance notices remain distinct
from vulnerability-gate results. Five independent Windows feature checks and
the dedicated no-secure-store warning tests (**2 passed**) also passed.
These local results do not establish unexecuted native smokes, installed
restart, macOS GUI, live judge behavior or a packaged update.

The documentation lanes perform local link/heading/whitespace checks. The
retired-probe checks exercise only the refusing diagnostic, without network
access. This January 2 local verification checkpoint does not claim a hosted
CI pass. Publication and hosted results must be associated with the exact
published commit; a run on an earlier head cannot validate a later change.
No installed executable was signed or replaced in this wave.

## Subsequent publication receipt and corrections

The pre-publication checkpoint above is retained as history. Application
commit `6a42dd39180d8281afcb3d9c89c3779f33702d34` and this documentation
wave at `8ff6de1ee01081d390460bfb716ab4a56a29a704` were published non-force
on main. [CI 53178029936](https://github.com/afalseskybroken/delcc/actions/runs/53178029936)
passed all ten jobs at `8ff6de1`, including actual Windows/Linux native smoke
steps and the five independent feature jobs. The older local checkpoint does
not supersede that exact-source receipt.

The [next adjudication](ASSESSMENT-2027-01-02.md) accepts DOC-R1/DOC-R2:
the standalone Excalidraw notices were added locally, rather than supplied
by the locked npm archive. Current notices/security guidance correct that
attribution in both languages. JetBrains full OFL delivery and exact AGE-copy
identity are now recorded in the [font inventory](font-provenance.json); the
earlier font-author/transformation chains and AGE regeneration remain open.
These updates refine DOC-6 without rewriting the dated conclusions above.
No source publication creates a Release or validates a running executable.
