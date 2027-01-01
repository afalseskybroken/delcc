# January 1, 2027 follow-up adjudication — wave 5

*Tiếng Việt: [ASSESSMENT-2027-01-01-W5.vi.md](ASSESSMENT-2027-01-01-W5.vi.md).*

Follow-up: [wave 6](ASSESSMENT-2027-01-01-W6.md) records a different overlapping
deletion cleanup race and historical testcase guidance. The previous exact-source
CI run `53137365221` passed all ten jobs at `d79cd79`; the local umbrella also
passed in the maintainer's normal context. These later receipts close the
verification checkpoints below for that SHA, without changing earlier failed runs.

The independent follow-up reviewed `e7a55e9412d2d0cec51c03a0e1336d2867ae42af`
against `a75e60e315401480b04e8dba9b02414adbfd93c4`. Its four concrete findings
are accepted with the scope below. Earlier repairs and their limits remain in
the [wave 4 record](ASSESSMENT-2027-01-01-W4.md). Source stays at unreleased
**0.3.64-alpha**. The [published 0.3.63 release](RELEASE-2027-01-01.md) and the
maintainer's running executable are separate artifacts.

## Findings and repairs

| ID | Adjudication | Severity / priority / effort |
| --- | --- | --- |
| F1 | Confirmed delayed legacy deletion can log out a newer Google session before its identity is bound. Alternative WIP layout; no remote takeover or live server revocation was demonstrated. | Low security, Medium reliability / P2 / Small |
| F2 | Confirmed delayed legacy lock completion can restore A's selection while B owns the resumed session. | Low security and functional / P2 / Small |
| F3 | Confirmed Linux cargo-test failure. Newly retrieved owner-authenticated logs establish the exact five failures; the independent review correctly did not guess their observed count. | Medium operational / P1 / Small plus hosted CI |
| F4 | Confirmed unavailable imported answers become scored empty answers, and legacy dedupe collapses null/empty. | Low–Medium functional / P2 / Small |
| S1 | Self-review: crypto continuations can mutate live records or restore a deleted profile; failed deletion feedback can outlive the logout it describes. | Low security and functional / P2 / Small, repaired with F1/F2 |
| V1 | Independent local umbrella stopped when the restricted host could not run taskkill successfully. Its fail-closed result is appropriate; no production defect established. | Verification / P2 / Small, rerun unchanged in normal context |

**F1 — ownership across deletion** `[fixed][P2][small]`. Capture the account,
active selection, login generation, operation generation and view generation
before the profile-store wait. Finish the requested deletion, but prevent a
stale completion from initiating logout against newer credentials. Report the
named deletion's durability through its original status element. A further
check prevents failed-deletion feedback from overwriting a login that completed
while the original logout was finishing. No extra judge requests are added.

**F2/S1 — lock and crypto continuations** `[fixed][P2][small]`. Hash and verify
against a detached profile; recheck ownership and unchanged form input before
committing. Selection changes and newer profile operations invalidate pending
work, even when no token is seeded. Preserve any credentials rotated by a
same-session refresh. Commit intentional selection before persistence, then
refuse stale selection/phase repaint afterward. Config lock/unlock uses the
same checks, preventing deleted-profile resurrection. Failed current writes
still report memory-only state.

**F3 — portable approval fixtures** `[fixed-source][P1][small]`. The old Linux
run `53120297725` passed nine jobs and failed its native test job with **93
passed, five failed, eleven ignored**. Two persistence fixtures and two
allowlist fixtures used Windows paths; the fifth assumed cmd.exe's lookup
error. Fixtures now use test-owned native absolute paths and serialized JSON.
The rejected-run fixture reaches the allowlist using an absolute executable
without launching it. Production absolute approval enforcement remains intact.

**F4 — imported expectations** `[fixed][P2][small]`. Missing, null or non-string
answers remain null and unscored; an explicitly empty string is retained and
scored. The dedupe key preserves that distinction for identical inputs. A
regression exercises real submission import, append, persistence, reimport and
Mock Submit case selection, including output/answer fallback and an explicit
empty output that must take precedence over fallback. Existing field and pool
caps are still covered.

## Verification scope

The existing CI-wired legacy suite now runs **17 checks**, including real config,
selector, resume and Google handoff handlers scheduled together. DOM, OAuth,
network, cryptography and storage are controlled; these fixtures are not live
server revocation or native secure-store/UI proofs. They cover successful and
failed delayed writes, locked and unlocked replacement selections, stale
hashing, deletion during hashing, refresh rotation and late feedback.

Local `npm run check` passed, including all seven sequential headless Chrome
suites, infrastructure 28/28 and zero npm advisory findings. Windows locked
native tests passed 109 (16 opt-in excluded); build and all-target Clippy
passed. Separate producer 16, PDB 8, GDB, Python/C++ File I/O, restricted
environment and idle/active shutdown smokes passed. Four in-memory negative
controls each detected reintroduced F1/F2/import/dedupe defects. Eight changed
public documents passed 97 local links. These are local Node 24.14/Rust 1.100
results, distinct from hosted minimum-toolchain and Linux proof.

Exact-source hosted results must be checked for the published commit.
The failed historical run remains failed; later checks cannot retroactively
make it green. The normal-context umbrella must pass unchanged, including
worker parent/child cleanup, before V1 is described as locally verified. Linux
tests and the previously skipped producer/PDB/GDB/file-I/O/Clippy steps must
actually execute before cross-platform closure is recorded.

## Other claims and remaining work

The review correctly recognizes prior durability, ordinary-page freshness,
absolute path, mixed math, immutable-action and RustSec changes. Its feature
inventory is source-scoped; scores are subjective assessments. Source versions,
local test counts, hosted jobs and published binary verification remain
separate evidence. This follow-up does not re-certify unchanged components.

- **[maintainability][P2][medium severity][large effort] Controllers/schema.**
  Continue incremental extraction of route ownership, persistence and request
  policy, with runtime validation at API boundaries. Preserve behavior and
  integration locks across default and legacy callers. A wholesale controller
  rewrite would obscure the bounded repairs in this wave. Catalogue/ranking
  global sorts still cost requests proportional to data; caps and pacing do not
  turn them into server-assisted sorts or prove a historical 429 resolved.
- **[dependencies][P2][medium maintenance][medium-large effort] Linux stack.**
  Keep the five unmaintained notices and glib unsoundness visible. Follow actual
  GTK/WebKit/Tauri dependency routes and compatible upstream releases, then
  repeat locked builds, smokes and single-instance behavior. Audit exit zero
  does not mean zero notices. This review established no application exploit;
  neither suppressing notices nor changing a framework in isolation is a
  justified repair. The earlier zbus vulnerability-version match is resolved.
- **[submissions][P2][medium reliability][medium effort] Ambiguous outcomes.**
  Public/homework warnings and acknowledgement last for the current mounted
  pane. Add full response-to-history/remount coverage and consider durable
  uncertainty keyed to account/problem only with a defined clearing policy.
  Preserve manual history review and a single initial POST. Do not invent a
  receipt API, automatically replay an ambiguous submission, or claim exactly
  once across reloads; contest durable intent recovery is a separate contract.
- **[verification][P2][medium][medium-large effort] Packaged updater/GUI.**
  Use isolated portable installations to test opt-in, stage, exit, helper
  replacement, restart, rollback and visible failure. Exercise actual native
  consent and close events on a dedicated desktop/VM. Keep the active preview
  untouched. Source fixtures, signature checks and hosted provenance establish
  narrower properties and cannot close the installed-app lifecycle or broaden
  claims to operating systems that were not exercised.
- **[execution][P2 conditional][medium][large effort] Isolation and grants.**
  If hostile-source containment becomes a requirement, define read/network
  policy for compile, Run and debug together, then use synthetic negative
  fixtures in an isolated environment. Current Windows Run restricts writes
  but still permits reads/network; compilers/debuggers retain user rights.
  Native consent and per-process grants remain disclosed. Grant revocation
  must coordinate active jobs and pending prompts, not merely change a setting.
- **[worker][P2 conditional][low][medium effort] Windows orphan ownership.**
  Cleanup of a still-live parent is tested; an already-exited parent's
  descendants remain outside the Node helper's guarantee. Robust lifetime
  ownership requires a native suspended launch and kill-on-close Job Object
  or equivalent backend. Preserve fail-closed cleanup errors and stopped
  batches. The optional worker handles trusted-code lifecycle and is not
  hostile-code containment, even after a successful taskkill fixture.
- **[provenance][P2][medium maintenance][medium effort] AGE/fonts.**
  Complete a reproducible AGE patch/regeneration recipe and reconcile
  Liberation font provenance and notices against the actual distributed
  files. Keep upstream sources, patch inputs, licenses and verification
  commands together so upgrades are reviewable. These remain acknowledged
  maintenance gaps; this wave does not change vendored assets or resolve
  their history through unrelated frontend tests or a prose assertion.
- **[release-operations][P2][medium][variable effort] Keys and publisher proof.**
  Maintain an independent protected signing-key backup and a documented
  rotation/recovery procedure. Windows Authenticode and independent rebuilds
  remain separate from the existing updater signature and hosted provenance.
  Verify bytes and source for each future release, and never silently replace
  an already published version. No release assets, private keys, global login
  settings or active executables are changed by these source repairs.

No new API endpoint, dependency, network destination, branding, parity header
or license change is part of this adjudication.
