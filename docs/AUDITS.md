# Audit trail

*Tiếng Việt: [AUDITS.vi.md](AUDITS.vi.md).*

This page records prior reviewers' reports and maintainer adjudications at the
named revisions. A historical “clean” verdict is limited by its method, fixtures
and observation date; it does not establish that the current source or an older
released binary is defect-free. Corrections and later findings remain visible.

## Read the right record

The [January 2 release-follow-up adjudication](ASSESSMENT-2027-01-02-W2.md)
records the contest recovery lifetime fix, ordinary-context worker cleanup
reproduction, font/notice integrity gates and remaining proof branches.
Source 0.3.65-alpha is unreleased; the published 0.3.64 assets stay unchanged.

The earlier [January 2 audit adjudication](ASSESSMENT-2027-01-02.md)
records accepted prior repairs, the stale-status fix, corrected
notice attribution, the [font evidence inventory](font-provenance.json), and
the exact-source final receipt for the previous uncertainty/docs wave.

The [January 2 release receipt](RELEASE-2027-01-02.md) records the verified
**v0.3.64a-alpha** Windows x64 download, full binary-source commit, build,
signature/provenance checks and seven-file public download round trip. Read the
January 1 follow-ups below, the [intent-store adjudication](ASSESSMENT-2027-01-01-INTENTS.md)
and the [public/homework uncertainty follow-up](ASSESSMENT-2027-01-01-UNCERTAINTY.md)
for repair decisions and remaining proof. Their unreleased/pending descriptions
retain their original dated checkpoints. The
[January 1 release receipt](RELEASE-2027-01-01.md) concerns the separate
**v0.3.63a-alpha** download, whose bytes remain unchanged. Later documentation
commits do not change either binary's source or CI.
The [January 2 documentation adjudication](DOCUMENTATION-REVIEW-2027-01-02.md)
records the outgoing-document review and translation repairs separately from
runtime verification.

The dated entries below preserve what was known at each revision, including
then-open PRs and later-superseded plans. Present-tense wording within an older
entry is historical. Use [BUILDING.md](BUILDING.md) for current commands and
[SECURITY.md](SECURITY.md) for current disclosures. The English and Vietnamese
indexes retain the same historical wave identifiers; neither is a fresh
reproduction of those reviewers' experiments.

## Assessment follow-ups — January 1, 2027

[Wave 4](ASSESSMENT-2027-01-01-W4.md) records durability, progress, toolchain,
worker and CI repairs. [Wave 5](ASSESSMENT-2027-01-01-W5.md) corrects its
remaining WIP profile races, legacy import semantics and portable native
fixtures. The old run's Linux failure is retained; source and release
verification have separate receipts.

[Wave 6](ASSESSMENT-2027-01-01-W6.md) repairs cleanup canceled by overlapping
legacy profile actions, expands actual-module lifecycle/crypto regressions and
corrects scan/privacy documentation. It records deliberate review of old blank
testcase expectations without inventing a destructive migration.

## Assessment follow-ups — December 30–31, 2026

[Initial adjudication](ASSESSMENT-2026-12-30.md) and [second-wave repairs](ASSESSMENT-2026-12-31.md) cover the opt-in updater, source-execution consent, signing isolation, failure visibility, profile markup and remote-media preference. Source checks and exact build receipts are distinct from released binaries.

## Self-audit and repair — 2026-12-13

[Source findings, repair vectors and scoped verification](SELF-AUDIT-2026-12-13.md)
records the self-audit from `108d2c4`, the 0.3.63-alpha candidate, added behavioral
regressions and remaining proof limits. Repairs are published on main at
`ee9cc6d`; local checks and exact-commit hosted CI passed all nine jobs. At that
December 13 checkpoint, the reported v0.3.62a 429 cause and official-client
v1.1.2 parity review were queued. Later request-volume repairs are recorded in
[wave 4](ASSESSMENT-2027-01-01-W4.md); they do not establish every historical
429 cause. The parity work likewise needs its own scoped evidence. Source
publication does not imply a new binary release.

## Claude Sonnet PR #5 review adjudication — 2026-12-10

[Claim-by-claim adjudication and fresh source sweep](PR5-SONNET-ADJUDICATION-2026-12-10.md)
records the supplied local review, retained pp1–pp8 probe pack, confirmed
privilege-removal hardening and remaining unverified items. The release candidate
integrates PR #5's Monaco/PDB changes with that hardening. Local checks were
repeated on December 11; exact-commit hosted CI subsequently passed all nine jobs.
The linked final receipt records source `43b04c1`, hosted artifact verification,
14 release-binary ACL assertions, publication and downloaded-byte readback for
`v0.3.62a-alpha`.

## Scoped Windows runner repair — 2026-12-10

Historical snapshot retained from main at `0d1c273`: this entry describes the earlier runner-only release preparation. The later December candidate is described in the December 10 adjudication above.

The interim 0.3.61-alpha release preparation isolates the restricted-launcher
repair from PR #5 onto main at `d3e0af9`. The runtime change is confined to
`src-tauri/src/restrict.rs`: it retains only the caller's already-enabled
`SeChangeNotifyPrivilege`, without adding or enabling a missing/disabled
privilege. Other privileges are disabled; LOW integrity, fail-closed launch
and target-file ACL checks remain. Prior Python/C++ old/new controls reproduced
and repaired a traversal-related `CreateProcessW failed (5)` cause while an
explicit target-file execution denial remained refused. Those fixtures do not
identify every possible ACL/policy cause of error 5 or the unspecified third
party's environment.

The Monaco font-metric and PDB framing repairs remain on the open
[PR #5](https://github.com/afalseskybroken/delcc/pull/5) for the broader audit and
an internal test build; this scoped source does not include them. Security
disclosures here describe this tree's existing PDB behavior, not the PR's
unmerged framing behavior. Prior successful PR checks apply to their recorded
revisions. Release-mode binary controls, exact-source hosted checks, asset
hashes and publication must receive their own receipts; this entry does not
claim that pending or unexecuted checks passed. The active maintainer preview
is not replaced by this preparation.

## Editor font metrics and Windows runner compatibility — 2026-12-08

These follow-ups concern editor caret alignment and Windows Run compatibility.
They were discovered after the published PR #5 head `5febf51`; its earlier green
CI results do not validate this new source. No existing preview binary has been
replaced as part of this investigation.

**MP-01 — stale editor metrics after font loading.** [severity:P2]
[state:scoped-fixed-verified] [difficulty:medium]
[vector:refresh-font-metrics] An editor measured with a fallback font can retain
its old character width after the selected font loads. A controlled local-font
probe reproduced roughly 12 pixels of caret lag on a short Python expression;
remeasuring restored alignment. The repair refreshes Monaco metrics when initial
fonts settle and subsequent font loads finish, guards callbacks after disposal,
and removes owned listeners. The new browser gate holds a font load, releases it
after editor creation, and verifies the actual changed glyph advance plus
caret-to-text alignment. It also checks continued typing, middle edits, undo and
disposal ownership. The old-wrapper negative control fails this geometry check;
the repaired wrapper passes without replacing the model.

**MP-02 — Python startup path warning.** [severity:P3]
[state:scoped-fixed-verified] [difficulty:medium]
[vector:preserve-existing-traversal] The old launcher disabled
`SeChangeNotifyPrivilege`, causing CPython 3.14.3 executable-path resolution to
fail with error 5 even when the program completed successfully at LOW integrity.
The repair preserves only the caller's already-enabled traversal privilege while
disabling other privileges; an absent or disabled privilege stays unavailable.
Regression coverage checks normal, disabled and removed traversal on duplicated
tokens, deliberate disabling of another held privilege, and LOW-write/MEDIUM-write
denial. Real Python validation passed executable-path resolution, standard-library
imports, correct sample output and preservation of intentional program stderr,
with measured integrity RID 4096 and no startup path warning.
This December 8 entry describes the preserved-traversal repair and its recorded
checks. It does not claim those checks exercised the later
`SE_PRIVILEGE_REMOVED` hardening.

**MP-03 — Windows child creation denied.** [severity:P2]
[state:scoped-fixed-verified] [difficulty:medium]
[vector:preserve-existing-traversal] Release source `214e83c` and published PR
`5febf51` retain the same relevant launcher behavior. The old PR artifact
reproduced `CreateProcessW failed (5)` and exit 3 for both Python and C++ behind
a parent directory denying traversal, while ordinary launches succeeded. The
MP-02 repair fixes this reproduced mechanism: the new artifact passes both
languages through ordinary and traversal-denied paths, while the target-file
execution-denial control remains refused. The 12 comparisons retain plain and
restricted launch controls. Error 5 has other legitimate access-policy causes; the third party's unspecified
environment cannot be identified from its report, and denied target execution
must remain refused without an unrestricted fallback.
The December 8 Python and C++ controls verify the recorded preserved-traversal
PR implementation. The new privilege-removal hardening is a separate source
revision; its fresh December 11 local controls are recorded in the adjudication
linked above.

Local Windows validation passed a fresh Vite build, the 16 existing
frontend/browser gates and the new Monaco font-loading browser regression.
Native validation passed the locked build, 84 ordinary Rust tests (11 opt-in
tests ignored), seven explicitly selected PDB production smokes and all-target
Clippy with `-D warnings`. The staged owned debug artifact passed the real-Python
positive control and all 12 Python/C++ launch comparisons, including preserved
target execution denial. The running preview was not replaced.

Hosted [run 48032773099](https://github.com/afalseskybroken/delcc/actions/runs/48032773099)
passed all nine jobs at repair commit
`459557d6027dd01db96bbc84745831d2f48e9ebc`. The native logs confirm 84 ordinary
Windows tests (11 ignored), 72 ordinary Linux tests (eight ignored), and seven
explicit PDB production smokes passing with none ignored on each platform.
The Linux-hosted browser job also passed the new Monaco font-loading gate.
These results establish the exercised matrix at that repair revision; this
receipt changes documentation only, and any later head has its own checks.
No universal error-5 closure or exact third-party environment diagnosis is
asserted. See [security posture](SECURITY.md) for the traversal exception and
remaining Windows sandbox limits.

## PR #5 follow-up: partial control output — 2026-12-08

Claude Sonnet 5.5's December 7 review targets `9c5a3d4`. The supplied review and
`AB-RESULTS-main-vs-PR5.txt` summarize Linux comparisons and three repeated smoke
passes. The expanded pp7/pp8 probe source and per-run logs were not supplied with
this follow-up, so its aggregate rates remain attributed observations, not
independently reproduced measurements. The earlier pp1–pp6 pack is separate.

[severity:P3] [state:fixed-verified] [difficulty:small]
[vector:leading-control-line-separator] The pp8 mechanism is confirmed in source:
an unterminated raw control-descriptor write prefixes the next stop marker, so
the strict parser misses it and the step can reach its 30-second deadline. Each
stop, locals-success and locals-error frame now includes a leading separator in
the same write as its payload and trailing newline, followed by a flush. This
also terminates partial output emitted during `repr` evaluation. Parser matching,
line caps and whole-reply refusal remain strict; arbitrary concurrent writes and
same-process nonce forgery remain outside this repair's guarantee.

The new `production_pdb_partial_control_prefix_smoke` asserts real progress after
short, repeated and over-256-KiB partial prefixes and a noisy `repr`, then verifies
Stop cleanup. The existing Windows/Linux `production_pdb_` filter selects this
seventh smoke automatically. Producer and Rust wire fixtures cover the changed
separator and exact physical-line boundaries. Local integration first passed
six of seven smokes and exposed a prompt-only output leak: trimming line endings
before removing the exact `(Pdb) ` prefix prevented that match. `wait_location`
now strips the prompt first. The regression asserts no prompt leaks into output,
and the EOF fixture still parses its entire identity output as JSON. The
initial failure is retained; the final run passed all seven smokes.

Final local Windows validation (Rust 1.100.0, Python 3.14.3) passed the locked
native build, 83 default Rust tests (11 opt-in tests ignored), seven explicitly
run PDB production smokes and all-target Clippy with `-D warnings`. A fresh Vite
build, 16 frontend/browser gates, 16 producer cases and the production advisory
policy passed. Negative controls rejected the old locals producer; a direct
wrapper probe showed its third stop hidden with the old wrapper and recognized
with the repaired wrapper.

Hosted [run 47962302627](https://github.com/afalseskybroken/delcc/actions/runs/47962302627)
passed all nine jobs at repair commit `8c43c0f`. The logs confirm seven PDB
smokes passed with none ignored on each of Windows and Linux, including the new
partial-prefix case. Ordinary suites passed 83 Windows tests and 72 Linux tests.
This receipt update changes documentation only; the PR checks identify the
result at any later head. Existing action-runtime deprecation warnings remain
separate CI maintenance work.

[severity:info] [state:verified-prior-revision] [difficulty:small]
[vector:platform-evidence] The reviewer's Windows gap is resolved for the prior
PR head: [hosted run 47721763805](https://github.com/afalseskybroken/delcc/actions/runs/47721763805)
passed all nine jobs at `9c5a3d4`, with six PDB smokes executed successfully on
both Windows and Linux. This evidence covers the selected fixtures, not a general
pipe-atomicity guarantee. The review and A/B summary are retained privately;
release signing/provenance, broader runtime coverage and the disclosed debuggee
trust boundary retain their separate scopes.

## PDB control-stream re-audit — 2026-12-07

A maintainer-supplied follow-up targets merged source `d3e0af9`. Its retained
pp1–pp6 receipts come from a newly compiled Linux test harness, not an identified
Windows release executable. They document nonce-aware forgery, direct-descriptor
interference, bounded floods, closed descriptors, command-stream theft and MI
nesting observations. The pack's exit codes alone are not regression assertions;
its broader build, browser, secret-scan and old-object-fetch claims have no raw
receipts in that pack and retain their separate evidence status.

[severity:P3] [state:disclosed] [difficulty:architecture]
[vector:debuggee-trust-boundary] Per-session nonces distinguish stale/accidental
frames; the same-process debuggee can read the wrapper nonce and forge or disrupt
its own control stream. This limitation was already disclosed and is now stated
explicitly in [SECURITY.md](SECURITY.md). Moving the wrapper cannot establish
process isolation. The debuggee's existing full user rights remain the relevant
execution boundary; the review does not establish host safety.

[severity:P3] [state:fixed-and-verified-local] [difficulty:small]
[vector:whole-frame-control-write] Success/error replies now include their newline
in one write, followed by a flush. A deterministic interleaving regression rejects
the original split-write producer and passes emitted frames through the real Rust
reader/parser without weakening whole-reply refusal. This narrows an avoidable
race; it does not promise arbitrary-size pipe atomicity or hostile-code isolation.

Initial hosted run `47720557812` exposed a race in the new Linux EOF fixture:
protocol EOF arrived before its completion sentinel was fully written. The
fixture now deliberately separates those events and waits on complete sentinel
contents with a bounded deadline, retaining verified Stop and cleanup assertions.

Windows local validation (Rust 1.100.0, Python 3.14.3, Node 24.14.0) passed:
83 default Rust tests; six serial real-PDB smokes, including the actual 30-second
command-theft deadline and recovery; 12 producer fixtures; locked build and
all-target Clippy; 17 frontend/browser/producer gates, fresh Vite build and the
production advisory policy. CI explicitly runs all six PDB smokes on Windows and
Linux; hosted minimum-version/platform results belong to the run at the PR head.
The audit's Linux timings and probabilistic forged-frame counts remain observations,
not thresholds. Prior PF04/PF06–08 receipts, GUI exit-event proof, macOS coverage
and release provenance retain their separate recorded scopes.

## PF04 and PF06–08 local verification — 2026-12-06

[Test-first verification and subsequent self-audit](PF04-PF06-08-VERIFICATION-2026-12-06.md)
([Tiếng Việt](PF04-PF06-08-VERIFICATION-2026-12-06.vi.md)) closes these four
findings locally, including two defects discovered during verification: late
consent persistence and failed-reaper-handoff directory deletion. Native tests,
real Windows consent cancellation, real idle/active GDB/PDB shutdown fixtures,
Python/Rust wire boundaries and deadline pipeline barriers passed. Minimum-version,
hosted Linux and GUI exit-event proof remain separately qualified. Historical
open statuses below describe their dated snapshots.

## PR #1 local follow-up — 2026-12-04

[Claim-by-claim adjudication and repair record](PR1-FOLLOWUP-ADJUDICATION-2026-12-04.md)
([Tiếng Việt](PR1-FOLLOWUP-ADJUDICATION-2026-12-04.vi.md)) reviews the local
Claude Sonnet 5.5 follow-up to `f341349`. It records the corrected Git range,
the source-supported PDB/MI/Linux findings, attributed scratch-only observations,
the three scoped repairs and local checks. PDB framing separates stderr from
the control pipe but is not a sandbox for code running in the same process.
PF04, PF06–PF08, R3a/R3d and release-proof branches remain open.

## 2026-12-02 post-fix residual audit (unreleased)

The later [post-fix audit](POST-FIX-AUDIT-2026-12-02.md)
([Tiếng Việt](POST-FIX-AUDIT-2026-12-02.vi.md)) records **nine open runtime
residuals: six P2 and three P3**. Five have diagnostic reproductions; four
remain source/concurrency-mechanism findings. These are qualified observations,
not nine full Tauri reproductions, and the runtime remedies are not implemented
by this publication. Four publication items (PUB01–PUB04) are fixed separately.
Portable diagnostic tools intentionally reproduce the known behavior; their
exit 0 is not a regression pass. The
[95-obligation register](audit-remediation-register-2026-12-02.json) and
[unsigned evidence receipt](audit-evidence-2026-12-02.json) preserve broader
implementation, verification, upstream and platform boundaries. Earlier passing
gate receipts below remain valid within their scope, not a defect-free verdict.

## 2026-12-02 source repair verification (unreleased)

This pass repairs the 0.3.61-alpha source based on commit
`ad564ead98f01d672d030f66b01ded327d744a75`. The working repair tree is not a
released binary or proof that an existing download contains these changes.
The detailed change register is [AUDIT-FIXES.md](../AUDIT-FIXES.md).

| Surface | Observed result and remaining boundary |
|---|---|
| Frontend | The integrated record has **16/16 stages exit 0**, with post-review affected-source checks and Vite/closure/all three app Chrome suites rerun successfully. Latest focused lifecycle/data suite: **39/39**; retained fixture counts include Markdown 28/28, session 29/29, infra 9/9, shared 21/21 and graph 11 checks. Final closure scanned **107 built files / 238 asset references**. |
| Native | Final Windows execution: **68 passed, 0 failed, 3 ignored**. Real production GDB and expanded Unicode/quoted-locals PDB smokes separately passed **1/1 each**. All **eight native gate stages** passed: clippy --all-targets with -D warnings, five independent no-default/custom-protocol/fonts-enum/job-mem-cap/secure-store checks, test compilation and the app debug build after fresh Vite. |
| Dependency repairs | cross-spawn 7.1.2 and KaTeX 0.19.1 replace the matched npm advisory versions. Fresh private npm ci and both production/full npm audits passed; both audits reported zero findings at all severities. RustSec reported no vulnerability matches after cookie/url repairs, with six retained notices and --no-yanked, as qualified in [SECURITY.md](SECURITY.md). |
| Mermaid compatibility | Real system Chrome: formula SVG/MathML and semantic fraction rendered; plain and math Mermaid-to-Excalidraw calls each returned valid three-element skeletons. Zero page/console errors, warnings or external requests. This does not establish Excalidraw canvas math visual parity. |
| CI and releases | Windows feature checks and Linux build-only are declared in CI. The manual source/build evidence workflow and explicitly enabled, separately scoped GitHub OIDC provenance job are staged but have not been dispatched. Neither supplies Windows Authenticode signing or retrospective proof for older binaries. |

Tests use selected deterministic fixtures and this Windows host. Remaining
verification includes broader navigation/account/locale/keyboard/editor and
large-graph matrices, real supported-WebView responsiveness and reload/IPC
stream ownership, and live server/API behavior. **No actual Tauri/WebView reload
scenario was run. Linux build and Linux/macOS runtime behavior, minimum-version
Node 22.13 / Rust 1.90 execution, hosted CI and signing remain unverified.**
Standalone worker descendant cleanup,
historical binary/source provenance, old remote-object fetchability and
independent reproducibility remain separate evidence branches. None is closed
merely because a narrower gate passed. No release was published by this pass.
Five RustSec notices remain selected in the Linux normal/build dependency tree;
chrono target attribution remains unresolved. This is not an all-target clean
claim. See [release verification](RELEASE-VERIFICATION.md).

## Historical reports

| Wave | Auditor | Method | Result |
| --- | --- | --- | --- |
| 1–7 | Claude Sonnet 5.5 | diff-driven, per pass | findings fixed in-pass; wave 7 came back clean |
| 8 | Kimi K3.1 Pro (via Qoder) | **whole-tree** sweep | 12 Medium + 18 Low, all 12 Mediums adjudicator-confirmed and fixed (#141–#144) |
| re-audit | Claude Sonnet 5.5 | whole repo at `105f1f0` | 4 code findings, all confirmed in source and fixed (#145); its own calibration note: diff-driven waves miss what whole-tree catches |
| 9 (tree-scoped) | Claude Sonnet 5.5 | whole tree at `edb9553` | 2 P2 findings confirmed and fixed (#154): unescaped boot-failure screen and raw server numerics; CI least-privilege + SHA pin; `taskkill` absolute path; all-validated-address pinning. Its four wave-8 items re-verified fixed in source |
| 10 (tree-scoped) | Buffy (Freebuff agent) | whole tree at `bc3530b` | 3 new findings: position-agnostic `taskkill` launch, host-only pin cache ignoring port, unbounded icon base64 decode; plus the wave-9 P2 batch fixed. The unscoped-`/submissions` question stays OPEN (needs maintainer scope call) |
| c (scoped) | Claude Sonnet 5.5 | `cph.rs`-only audit at HEAD | C1–C10; the consent layer hardened in #158 (the dialog defaults to NO, the inputs sanitized, symlinks refused, dialogs off the async runtime, exclusive temp dirs, Rust-side request bounds, the registry validated + serialized). C1 — the sandbox-free interpreter execution — is RULED accepted-posture (the documented doctrine); a restricted-token sandbox is a future epic (since realized for the RUN path in #159/#160, amended #163 — compile/debug stay unwrapped; see SECURITY.md) |
| 11 (Qoder-routed) | independent | diff + trust-boundary sweep at `ad0c472` | 10 Medium confirmed in source with reproductions; 6 fixed in #156 (DNS-pin canonicalization, fail-closed Job, Stop-during-step, javac toolchain, PDB slice-first, bounded event queue) + 2 Lows; 4 architecture-scale findings ruled for the next tranche (bare-name pinning, probe containment, worker-side regex matching, session-owner binding); the unscoped-`/submissions` question CLOSED by He's ruling in #155 |
| 12 (Qoder-routed) | independent | whole-tree + trust-boundary sweep at `993bf52` (+#162 lane) | 1 HIGH + 6 Medium + 18 Low + 2 Info. The HIGH — the #159–#161 sandbox epic had wrapped COMPILE too, so a LOW-integrity g++/rustc could not write MEDIUM `%TEMP%` (C++/Rust compile broken in the shipped binary, reproduced live) — plus all 6 Mediums and 15 Lows fixed in #163: compile exempted from the wrap (the RUN stays fail-closed sandboxed), the false fallback/network-deny disclosures corrected, redirect-hop DNS-pin canonicalization, bare-name execution pinning, contest-scope paging, char-boundary truncate (the mutex-poisoning panic), boot-resume owner binding, argv quoting, cfg-gated launcher dispatch, secure-store first-boot contract + off-thread put/del, detector symlink refusal, bounded consent-dialog cooldown, request/registry size caps, the probe deadline race, the gdb `wait_stopped` desync, regex-worker lifecycle + bounded hang memory, the Stop-step race. 3 hypothesis Lows adjudicated and disclosed (W12-19 latent desync fixed + residual; W12-24/25 verified non-issue/unestablished against the judge). DebugMode (W12-22) shipped as #162; the #162-lane findings (W12-L1..L4) fixed in #165 (the Join double-fire de-collided, the scoreboard payload key matched, the case leaves keyed by submission id bounded, the dead wiring removed + the panel clamp/role/thrash); the wave-11 deferred Lows (L06/L08/L10/L11/L15/L16–L18) closed in #164; the consent path-string/symlink/coalescing residuals disclosed in SECURITY.md |
| re-deployed wave 10 (tree-scoped) | Claude Sonnet 5.5 (redeployed) | whole tree at `a03b446` | S1 the debug lane is an unsandboxed page-reachable execution path post-#159 (the "same blast radius" line false) → DISCLOSED in #166, sandboxing = deferred maintainer decision; the bidi/format-char consent-dialog Low confirmed across all three sites → fixed in #166 (Cf stripping at the sinks); S2/S3/S4 verified accurately disclosed. Adjudicated by the Qoder lane (delcc-wave10-adjudication-and-sweep-2026-11-13.md); its independent sweep of the fresh #164/#162/#165 code added the SSE bounds Low (fixed #166) and verified the stream transport/DebugMode/W11-tranche sound |
| re-deployed wave 11 | Claude Sonnet 5.5 (redeployed) | whole tree at `a03b446` (GitHub) | five stream findings: N1 (slice-overlap panic) + N2 (no concurrency cap) already fixed in the unmerged #166 lane; N3 (the pump ignores channel-send errors — a heartbeating server kept a dead page's pump alive) + N4 (dead line-cap check) fixed #168; N5 (the docs did not inventory the stream commands) fixed #168; the bundled-fonts OFL gap ruled maintainer-gated (provenance byte-verified, no guessed license texts shipped). Adjudicated by the Qoder lane (delcc-wave11-adjudication-2026-11-13.md) |
| 13 (final sweep) | Qwen-4-Max-Preview (Qoder-routed) | live OpenAPI re-verification + merged-tree gates at `6ab73d0` | the official API dropped `is_organization_private` from the problem schemas (verified live by the GLM audit lane) → adapted #169; `?ended=true` + `can_view_ended_leaderboard` left unimplemented (gated parity decision); the #167 Rankings drill re-implemented on the global public-submissions list (the contest feed is participation-only — the old drill showed YOUR rows); all gates re-run green by the GLM audit lane |
| 14 (re-deployed wave 13) | Claude Sonnet 5.5 (redeployed) | whole tree at `9209bcf` | L1 (the stream-stop wakeup race — notify_waiters stores no permit) verified REAL and fixed #174 (notify_one, the auditor's own minimal shape); the font licenses, the sandbox telemetry, and the debug pin verified closed; the slim plugin's closure built and checked by the auditor itself. THE POLICY PUSHBACK, RULED BY THE MAINTAINER (2026-11-14): the exam-contest parity plan comes DOWN from the repo-facing docs — the repo keeps the badge, the server-verbatim join gate, and a DORMANT scaffolding folded into the normal contest-flow transport module (the session vocabulary, the error taxonomy, the endpoint-path constants; nothing wired, nothing called, nothing client-visible beyond what already ships), wired only when the public spec grows the paths. Transparency stays at the level of what exists, not how it would work. The engineering scorecard held (L1 closed within a day, the ranking code escapes what it should). **CORRECTION, later the same day:** a follow-up tip commit dropped the dormant scaffolding from the external tree entirely (the maintainer's final ruling — the sentence above describes the intermediate state); the external tree carries the display field, the badge and the join gate alone, and the history rewrite removed the repo-facing plan doc from the #172 commit's tree as well. |

| re-deployed wave 14 | Claude Sonnet 5.5 (redeployed) | whole tree at the pre-rewrite tip (`d10e4fd`) | all gates green on the auditor's side (incl. a regex secret scan over the full history); the tip purge verified (no exam-session code anywhere, the badge + the README warning stand). Three process findings, all adjudicated and fixed: **(1) the history rewrite had not landed** — the plan doc stayed reachable from `main` through the #172 tree; FIXED: the chain rewritten from #172 (the doc dropped from every tree, the two commit messages scrubbed, the final tree verified byte-identical, the old chain kept as a local-only backup ref; pre-rewrite hashes recorded in this file and in the auditor's docs now dangle by design); **(2) the closure gate was blind to relative chunk refs** (16 chunks referenced only as `./x.js`, incl. Monaco's six language chunks — a deleted chunk passed the gate) and unwired in CI; FIXED: the relative-ref pass added (resolved against the referencing file's directory), the gate wired after the production build in the frontend job and as `npm run test:dist-closure`, the failure mode verified by deleting a chunk; **(3) the ledger described scaffolding the tree no longer has** — corrected (the ledger + this row). The attestation ruling recorded: a heartbeat shim is shippable only if it sends exactly what the public spec defines and says so openly; any integrity/lockdown ATTESTATION claim is the line that never gets faked. Maintainer ruling: attestation is graded — delcc reports its true level and never asserts one it does not hold (the Play-Integrity observation: spoofing exists, so the honest-level disclosure is the only defensible posture); codified in SECURITY.md's scope-posture section |

| 15 (scoped) | Claude Sonnet 5.5 | the device.ts v2 DRAFT (the unwired auditor-feed copy, 326 lines; the live tree at `f4ac472` read for context) | four code findings, ALL purpose-independent and ALL fixed in the draft: **D1** the mint path skipped the bounds checks the store validator enforces — an out-of-bounds contest key or user id would mint + save an entry the next load rejects, shredding the ENTIRE store (fixed: validate at mint, refuse); **D2** the doctrine's own leftover-entry claim undercounted — a plaintext localStorage entry shows the contest key, the account name AND the mint time (fixed: the claim states exactly that, and the wire-up routes the store through the DPAPI secure store); **D3** the server-observed `endHint` was accepted with only `Number.isFinite` — a bogus value could shred an entry immediately or keep it forever (fixed: sanity-clamped); **D4** one stale shape comment (fixed). D5 (the single-window assumption) was already recorded. **THE POLICY DISSENT, RULED BY THE MAINTAINER:** the auditor reads the per-(contest, account) device key as an identity layer designed to pass exam-session checks while providing none of the properties they exist to establish — circumventing an integrity control — and limited the audit to purpose-independent defects. THE RULING: the dissent is documented and the design stands. The device key is a participation CREDENTIAL carrying no integrity or lockdown assertion — the auditor's own attestation line (wave 14: "the line is attestation") is not crossed; the official client's id is equally self-minted and equally hardware-unbound (a random UUID in a plaintext file), so the server's binding was never a hardware-trust control; the server adjudicates verbatim and delcc never claims the proctored client's properties; and the operator-agreement path the auditor asks for IS the design — the disclaimer screen's three choices (back out / download Official / proceed with the truth stated). The auditor's scope limitation is recorded with respect. The standing recommendation (practice use, not graded/proctored contests) is unchanged and unchanged by this ruling. |

| 16 (re-deployed wave 15) | Claude Sonnet 5.5 (redeployed) | whole repo at `95224f7` + a DEEP DIVE on the device.ts v2 draft — RUN, not just read: Node 22 with type stripping, an in-memory localStorage polyfill, two module instances sharing one store, 17 probes | all gates green on the auditor's side; the wave-14 items verified closed (the closure gate re-tested sensitive by his own hand — deleting a chunk now fails it). #177 findings, all fixed in #179: **H1** the request-id/idempotency minters fell back to `Date.now()`+`Math.random()` when the CSPRNG path failed — exactly the collision class the layer refuses (fixed: fail closed, consistent with the device id); **H2** the ids carried `delcc-req-`/`delcc-idem-` prefixes while the comment claimed indistinguishability (fixed: both are UUID v4 now — the same shape match #178 gave the device id, no prefix, no format divergence); **H3** a repo-facing comment cited a binary offset from the official client's internals (fixed: the comment cites the observable wire behavior; the mechanics stay off-repo); H4 documented, no action. **The deep dive's new findings — the harness caught what static review missed:** **D7** two concurrent mints in one instance raced read→await→write and silently lost an entry (fixed in the draft: the store mutations run serialized through a promise-chain mutex, with a re-read after the await); **D8** the HKDF salt's NUL separator is ambiguous if an input contains NUL — two different (key, user) pairs derived the same key (fixed: control characters rejected at mint, the assumption now enforced); **D9** the cap-4 evicted by insertion order, dropping an ACTIVE entry while an expired one stayed (fixed: evict expired-first, then soonest-ending, then oldest); **D10** an endHint-less entry could never be backstopped (fixed: the sweep shreds pre-F3 fossils); **D6** delcc's tree has NO single-instance guard — two racing instances could change an identity mid-contest (recorded as a WIRE-UP REQUIREMENT: the tauri single-instance guard joins the wire-up commit). D1-D3 verified REAL by his probes and verified fixed against the maintainer's feed copy description. **The policy section, resolved:** the auditor RETRACTED the wave-15 "circumventing an integrity control" wording, agrees the attestation line holds and the draft carries no integrity claim; his remaining hold — per-account keys remove the same-machine multi-account correlation an OS-lifetime id would provide — is accepted as a DISCLOSURE-PRECISION item (the wire-up SECURITY.md row states it exactly, alongside the IP/account correlation that remains available to the server); his operator-agreement point is recorded as an open governance question that belongs to the exam operator and the judge's own gates, not to delcc's claims. Rating: derivation 8/10, state handling 5.5/10 → the state layer now has the mutex, the enforced salt bounds, the honest eviction and the fossil sweep. |

| 17 (re-deployed wave 16) | Claude Sonnet 5.5 (redeployed) | whole repo at `6715dce` | all gates green on the auditor's side; D6/H1/H2/H3 verified closed, the history rewrite confirmed landed. **THE CENTREPIECE:** the auditor's deep read of #182 found what the wave-10 audit MISSED and he self-reported: `label_dir_low` passed the descriptor pointer where a SACL pointer belongs — the label call very likely failed on every run since #159, the run continued unlabeled, and #159–#181's "labeled corner" disclosures were false in practice. #182 fixed the API misuse; the maintainer's follow-up (#186) went further: the corrected route STILL failed (ERROR_NO_TOKEN 1008 — the post-creation SACL write needs SeSecurityPrivilege), proven by the NEW containment test, and was replaced with the documented no-privilege path (the label at directory CREATION, `create_dir_low`), the label-presence test (the icacls read-back) pins it in CI, and the labeling failure names its OS error (the P2 ask). The auditor's residual notes: the fail-closed refusal text now explains why, the `sandboxed` flag is honest-true by construction, the debug lane/compile stay unsandboxed as documented. **The privacy note** (the code-share uploads your source to the judge) is already disclosed in SECURITY.md's code-share row. **The supply chain:** the audit findings (zvariant_derive unmaintained, glib unsound) live in the zbus D-Bus stack — verified ABSENT from the Windows binary (`cargo tree --target x86_64-pc-windows-msvc`: zero hits; the linux-only target-gated deps). **P2's D7–D10 verification** was executed by the maintainer's harness (`tools/draft-verify-d7d10.mjs`): ALL VERIFIED against the current draft (the mutex, the NUL rejection, the expired-first eviction, the fossil sweep, the cross-account guard). **P1's Windows containment test** landed as the label-presence test (the enforcement is kernel-policy-dependent; the LOW-token half is runtime-exercised by every run). The recommendation is unchanged. |

| 18 (the GLM recarve sweep, adjudicated) | the Tencent-Hy4 GLM lane (the independent sweep) | the recent passes #170-#173 + the Ranking patch + the debug/runner ownership boundaries + the docs + the live contract (`recarve-2026-11-14/findings.json`) | three reproduced Ranking defects FIXED in the lane's own patch (SW-R1 the zero-problem boards' split layout, SW-R2 the refresh discarding the focused score button, SW-R3 the height-only resize missing the self-ghost); NINE findings recorded for the next authorized fix pass — **ADJUDICATED AND LANDED as pass #187 (2026-11-28):** SW-N1 (the stop-after-interrupt publication race, both debug lanes), SW-N2 (the disposal-during-startup session leak), SW-N3 (the unchecked kill_tree retiring the watcher), SW-G1 (the sandbox disclosure erased by controls()), SW-G2 (the detached pin owner surviving the view replacement), SW-G3 (the pinned-JSON self-click dismissal), SW-B1 (the kaa/kab locale chunks shipping — the locale family extended to [a-z]{2,3} with the 3-letter regions), SW-D1 (the Liberation provenance stated exactly in THIRD-PARTY-NOTICES.md — both eras disclosed, nothing invented); **closed by citation:** SW-B2 (the closeBundle counters landed in 0f6f07c pre-finding) — and the overlapping Hy4 native queue: NQA-2/NQA-3 superseded by #182+#186, NQA-1 (the SSE slot exhaustion) FIXED, SW-N1/N2/N3 = the same lineage, NQA-4 closed in #180. The disposition stands: "nine verified findings recorded for the next authorized fix pass" — that pass is this one. |

## Disclosures and retained historical observations

- The December 2 RustSec check retained six notices: none in its inspected
  Windows normal/build tree; five in Linux; chrono target attribution was
  unresolved. That historical check excluded yanked packages. Later scans and
  the current policy are recorded separately in [SECURITY.md](SECURITY.md); do
  not transfer the old scanner options or target attribution to a new run.

- The previously recorded Mermaid/KaTeX chain (four low entries) is a historical result, not
  a standing current baseline. On 2026-12-02 the dependency repair resolved
  `cross-spawn` 7.1.2 and KaTeX 0.19.1 throughout the installed graph; a fresh
  production-only npm audit reported zero at every severity. The first scoped
  override attempt left an old nested lock entry; fresh lock reconciliation and
  private npm ci, rather than an assumption about overrides, established the
  final result. The narrow offline Chrome math/conversion gate passed. See
  [SECURITY.md](SECURITY.md) for the dated npm/RustSec results and retained notices.
- The AGE annotation layer (pen/erase marks) is bitmap-based screen space —
  pen marks do not follow graph zooms (v1 semantics, disclosed in the
  release notes since #152).
- The non-Windows consent boundary: production source execution, toolchain
  changes and update preference changes refuse without native approval. Test
  fixtures authorize explicitly; these are not production dialog evidence. Disclosed in code and [SECURITY.md](SECURITY.md).
- Browser-level pinch in the desktop app is subject to WebView2's known
  divergence from Chrome ([WebView2Feedback #5179](https://github.com/MicrosoftEdge/WebView2Feedback/issues/5179)):
  wheel/ctrl+wheel/buttons cover every webview-reachable input, and page-side
  code cannot catch gestures the webview never emits.

## The rule

An auditor's misfire is documented, not hidden; a confirmed finding ships
fixed, not argued. The audit trail is the project's face — same standard as
the code.


## PR #1 local review — December 3, 2026

[Claim-by-claim adjudication](PR1-REVIEW-ADJUDICATION-2026-12-03.md) covers the maintainer-supplied local Claude Sonnet 5.5 review of8229aee. PF01/PF02/PF05/PF09 receive scoped follow-up repairs; five prior runtime PFs remain. The review base/version and dead-reaper blocking-send claims are corrected; CI runner/platform failures are repaired subject to fresh hosted validation. Source review is not human review, workflow dispatch, signing or release approval.
