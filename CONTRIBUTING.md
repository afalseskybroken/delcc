# Contributing to delcc

Read this before opening a PR. delcc is small, opinionated, and runs on a
strict gate discipline — a change that cannot pass the gates below will not be
merged, and a change that fakes its way past them gets reverted. The license is
**PolyForm Noncommercial 1.0.0**: by contributing you accept that your work is
distributed under it (see README §License).

## Prerequisites

- Node 22 LTS ≥ 22.13.0 or Node ≥ 24.0.0 (the VM-based test suites require `--experimental-vm-modules` on
  some Node versions — the commands below carry the flag; keep it)
- Rust ≥ 1.90.0 + the Tauri v2 prerequisites for your OS (Windows: WebView2 +
  MSVC build tools — see [BUILDING.md](docs/BUILDING.md))
- `npm ci` (not `npm install`) for a reproducible tree

## Layouts

`DELCC_LAYOUT` selects the compile-time UI lane: `tmath` (default, the parity
lane users run), `baseplate` (original tab UI), or `wip` (reference iteration).
All three must keep passing
gates; the i18n dictionaries are shared across lanes. Build order matters:
**frontend (`vite build`) before cargo** — the Rust `generate_context!` macro
embeds `../dist` and fails confusingly if it is absent or mid-write.

## The gate battery (all of it, real exit codes)

Use `npm run check` for the sequential local frontend/build/browser/advisory
battery, or `npm run check:native` to include RustSec and locked native checks.
The [build guide](docs/BUILDING.md#test-suites) lists tool prerequisites and the
CI-only platform/feature and opt-in smoke coverage. RustSec vulnerabilities now
block normal PR/main CI and evidence builds; maintenance notices remain visible.

```
node scripts/check-runtime.mjs
npx tsc --noEmit
npm run lint
npm run format:check
node --test scripts/test-app-updates.mjs
node scripts/test-legacy-ui.mjs
node scripts/test-settings-ui.mjs
node scripts/lint-i18n.mjs
node scripts/lint-versions.mjs
node --experimental-vm-modules scripts/test-tmath-md.mjs
node --experimental-vm-modules tools/verify-session-integrity.mjs
node --test scripts/security-markup.test.mjs
node --test scripts/test-audit-infra.mjs
node --experimental-vm-modules scripts/test-audit-shared.mjs
node --experimental-vm-modules scripts/test-audit-frontend.mjs
node scripts/test-audit-frontend-graph.mjs
npx vite build
node scripts/test-dist-closure.mjs
node scripts/test-tmath-statement.mjs   # browser, offline fixture, system Chrome
node scripts/test-profile-ui.mjs        # profile links and opt-in update settings
node scripts/test-audit-workspace.mjs   # workspace, homework and community state
node scripts/test-tmath-boot.mjs        # browser, real boot path
node scripts/test-tmath-editor.mjs      # browser, font loading and typing geometry
node scripts/test-audit-mermaid.mjs    # Mermaid math + Excalidraw conversion, offline
node scripts/test-tmath-tools.mjs       # browser, the tools panel (5 blocks)
npm audit --omit=dev --audit-level=high  # block production high/critical; service failure is failure
# then, for Rust changes:
cargo test --locked -j 2                         # in src-tauri/
cargo clippy --locked -j 2 --all-targets -- -D warnings  # warnings are failures
```

Never trust a piped exit code (`cmd | tail; echo $?` reports *tail's* status).
Redirect to a file and read it.

- `lint-i18n` — every UI string key must exist in **en-US, vi-VN and zh-CN**
  and in the `Dict` interface in `src/i18n/index.ts`. Three locales, not two.
- `lint-versions` — SEVEN files carry the version: `package.json`,
  `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.lock`,
  `package-lock.json` (the same `X.Y.Z-tag` machine version), and both README
  files' "What works" heading with the matching human release name
  (`v0.2.23a-alpha` style). Update all seven when bumping — the two lock
  files are the classic miss (lint-versions once passed while they lagged;
  the law has since been tightened).
- `security-markup` — guards the escape-first doctrine. If your change touches
  HTML sinks, extend the suite in the same pass. `text(key, vars)` accepts raw variables and escapes exactly once; direct `textContent`/title/ARIA setters use `t()`.

The advisory policy uses an explicit production high/critical threshold, not a claimed historical baseline. CI checks report shape and the real exit status; low/moderate findings remain reviewable. Build/release evidence and publisher limits: [RELEASE-VERIFICATION.md](docs/RELEASE-VERIFICATION.md).

## Commit style

One concern per commit when practical. Prefixes:

- `fix:` — defect repair (cite the symptom and, if known, the cause)
- `feat:` — new behavior
- `docs:` — documentation only
- `release:` — version bumps + release artifacts

## Doctrine digest (the short version — see SUCCESSION.md for the full text)

1. **Honesty over polish**: no fake buttons, no stubbed flows, no silent
   truncation; a feature that cannot be finished honestly is left out and
   listed as a limitation.
2. **The user's machine is the user's**: the Windows Run path uses a restricted
   LOW-integrity token to limit writes; file reads and network remain possible. Compile/debug and the
   distributed worker run at the user's own privilege; nothing phones home
   except the judge API, public judge profiles, gravatar.com (validated public
   avatars), GitHub Releases (update checks), and the images/embeds inventoried
   in SECURITY.md. Any new network call means updating SECURITY.md **in the same
   pass**.
3. **Escape-first everywhere**: interpolated values pass `esc()`; URLs pass
   `safeUrl`; embeds are YouTube-only; DOMPurify is the final gate, not the
   only one.
4. **Untrusted local data**: anything loaded from localStorage is validated and
   capped. Never trust a stored id.
5. **Tokens never appear in logs, commits, or docs.**
6. **The API contract is read-only**: never invent endpoints; verify against
   the live spec (`https://oj.tmathcoding.vn/api/v3/openapi.json`).

## What lives outside this repo (private by design)

The maintainer ledger (`todo.md`, `states.md`), the API-doc mirrors
(`../docs/api-docs.md`, `../tools/openapi-frontend.json`), and release
staging are workspace-private. If a doc here references them, treat the live
OpenAPI spec as the public canon. Do not "fix" such references by deleting
them — annotate instead (see README §Contract for the pattern).

## Cutting a release

A release is the maintainer's call. The mechanical pattern: tag
`vX.Y.Za-alpha` targeting the release commit by its **full SHA** (the short
form is rejected by the API), with release assets — `delcc.exe` (the release
build), `delcc-vX.Y.Za-alpha.zip` (the same binary zipped, for hosts that
block raw executables), and `hash.txt` (`delcc.exe SHA256=<UPPERCASE HEX>`).
Automatic updates also require `delcc.exe.sig`; see
[AUTOMATIC-UPDATES.md](docs/AUTOMATIC-UPDATES.md). Provenance defaults on in the
manual build-evidence workflow. Keep the signing key outside source.
A post-release defect ships as the next version; fix-forward is only for
unreleased versions.

## Pull requests

Small, single-concern PRs pass fastest. Include: what changed and why, which
gates you ran (with their real exit statuses), and a SECURITY.md diff if the
network surface moved. Non-commercial use only (license above) — PRs that add
telemetry, analytics, forced-update checks, or undocumented endpoints are
rejected on sight.
