# PUBLISH.md — maintaining the public repository

The repository has been public since 2026-10-25. Use this runbook for later
contributions and authorized releases. The contribution guide defines the
current gates and review process. [Repository](https://github.com/afalseskybroken/delcc)
· [CONTRIBUTING.md](../CONTRIBUTING.md)

*Tiếng Việt tại [PUBLISH.vi.md](PUBLISH.vi.md).*

## Before publishing a change

Work in an isolated branch or checkout. Read its Git status and recent history,
keep the change scoped, and run the affected gates from BUILDING.md and the CI
workflow. Include the source revision, what changed and the checks performed in
the PR. [BUILDING.md](BUILDING.md) · [CI workflow](../.github/workflows/ci.yml)

External contributors use their own attribution for the fork-and-PR flow.
For maintainer-controlled publication from the project workspace, verify commit
attribution and the configured GitHub accounts before each push or merge.
That workspace uses `afalseskybroken` and its noreply address as shown below.
Correct any mismatch before publishing from that workspace.

```sh
git config user.name
# afalseskybroken
git config user.email
# 347668057+afalseskybroken@users.noreply.github.com
gh auth status
# Verify afalseskybroken is available and the publication command uses it.
```

Other authenticated accounts may legitimately coexist. Do not log them out or
change the user's global active account for this task. Use the repository's
intended owner account in the publication process without printing its token;
keep noninteractive credential settings scoped to automated child processes.

Stage the intended files explicitly, inspect the staged diff and check the
author identities of the commits being pushed. File names covered by
`.gitignore` can still enter history if they were already tracked or are
force-added. Review the actual staged contents.

```sh
git status --short
git diff --cached --stat
git diff --cached --check
git diff --cached
```

Push the branch and open or update its PR unless the maintainer has explicitly
authorized direct publication to `main`. Fetch the destination first, integrate
concurrent changes, and use a non-force push. Record hosted results for the exact
published head. The maintainer or delegated reviewer merges an authorized PR
after reviewing its diff and checks. Resolve failed checks and inspect the new
result; a green run at an earlier SHA does not validate the new head.

## Private workspace material

The public source includes application code, supported test fixtures and
documentation intended for contributors. The maintainer's workspace also holds
private material. Review new paths deliberately against the versioned ignore
rules. [.gitignore](../.gitignore)

| Material kept private | Reason |
|---|---|
| `todo.md`, `states.md` | Local ledger, workflow history and working notes |
| `chunks/`, `BUNDLE.md` | Relay bookkeeping and contracts |
| `tools/carve-account.txt` | Extracted third-party proprietary source |
| Ignored maintenance scripts and unwrap tooling | Local paths, lane context and private relay inputs |
| `.audit-fix-evidence/` | Raw receipts, scratch data and locally staged artifacts |
| Credentials, runtime profiles and private captures | Account and user data |

Keep credential values out of source, commit messages, logs and reports. Code
identifiers such as `savedPw` and empty example fields require review in context.
Check documentation links for private path assumptions and publish the decisions
contributors need in repository-relative documentation.

## Releases

The maintainer chooses the release scope. Follow the current seven-file version
rule and release procedure. Publish only an authorized tag targeting the full
source SHA and its matching executable, versioned ZIP, SHA-256 record and
version-bound `delcc.exe.sig`. Attach available build/check/toolchain evidence
from that same source and build. Source publication does not authorize a binary
release or replacement of an executable in use. Never replace published assets
with another build under the old tag; runtime repairs need a new version.
Signing, provenance and independent reproduction each need their own recorded
evidence. [CONTRIBUTING.md](../CONTRIBUTING.md#cutting-a-release)
· [RELEASE-VERIFICATION.md](RELEASE-VERIFICATION.md)

## Publication history

Initial publication completed on 2026-10-25 at commit `b5f8163`. The original
staging sweep removed private relay files and changed absolute workspace links
to repository-relative links. That sweep records the initial publication state.
Each later contribution still requires review of its own contents.

The project adopted PolyForm Noncommercial 1.0.0 in pass #75. The repository's
license file defines the terms. [LICENSE](../LICENSE)
