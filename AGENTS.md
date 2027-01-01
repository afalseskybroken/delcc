# AGENTS.md — standing instructions for coding agents

If you are an agent (human-supervised LLM or automation) working in this
repository, this file is your entry point. It compresses the rules that keep
agent work mergeable. Human contributors: [CONTRIBUTING.md](CONTRIBUTING.md).

## Non-negotiables

1. **Read state before writing code.** `git log --oneline -5`, `git status`,
   and the latest ledger entries first — other agents and the maintainer
   commit between your sessions. Never edit from memory.
2. **Honest-client doctrine is the spine.** No fake features, no stubbed
   flows, no telemetry, no analytics, no forced updates, no undocumented
   endpoints. Violating it is the only mistake that gets a whole pass
   reverted. Read the digest in [CONTRIBUTING.md](CONTRIBUTING.md) and the full
   rules in [SUCCESSION.md](docs/SUCCESSION.md).
3. **The API contract is read-only.** Never invent endpoints. The public canon
   is the live spec at `https://oj.tmathcoding.vn/api/v3/openapi.json`;
   `docs/api-docs.md` references in this repo point at the maintainer's
   private mirror. When code starts talking to anything new, update
   `docs/SECURITY.md` in the same pass — the network-surface list must stay
   complete and honest.
4. **Encode for the destination exactly once.** Localized HTML uses
   `text(key, rawVars)`; do not pre-escape its interpolation values. Direct
   `textContent`, title and ARIA sinks use raw `t()` translations. Other HTML
   interpolation uses `esc()`, URLs use `safeUrl`, embeds are YouTube-only, and
   DOMPurify is the final markup gate. Untrusted local data (localStorage) is
   validated with caps on load.
5. **Tokens never appear in logs, commits, or docs.** Diagnostics log message
   strings and status codes only.

## Build and gate discipline

- `npm run check` serializes the local frontend/build/seven-browser/npm-advisory
  battery and the selected Rust formatting check; `npm run check:native` adds
  RustSec and locked native checks. See [BUILDING.md](docs/BUILDING.md) for
  prerequisites, including Rustfmt. The separate CI platform/feature matrix and
  opt-in native smokes still apply. RustSec vulnerabilities block main/PR and
  evidence builds; maintenance notices remain visible and must be triaged.

- The current gate commands and toolchain requirements live in
  [BUILDING.md](docs/BUILDING.md) and the executable
  [CI matrix](.github/workflows/ci.yml). Run the full affected battery on every
  pass that could touch it: runtime capability, TypeScript, i18n, seven-file
  versions, Markdown, session, semantic markup, infrastructure, shared,
  frontend and graph regressions; then Vite, asset closure and all seven offline
  browser suites. Native changes also require locked build/test/clippy and
  the relevant independent feature/platform checks. A local pass does not
  establish an unexecuted hosted or minimum-version check. New regression locks
  must be wired into CI.
- The blocking dependency policy is production high/critical findings:
  `npm audit --omit=dev --audit-level=high --json`, followed by
  `scripts/check-advisory-policy.mjs` with the actual npm exit status. Service
  failure or a malformed response fails the gate. Low/moderate findings remain
  visible for review; there is no asserted historical no-growth baseline.
- **Never trust a piped exit code.** `cmd | tail; echo $?` yields tail's
  status. Redirect to a file and read it. This exact trap has produced a false
  BUILD_OK and a hidden type error before.
- **Build order: vite before cargo.** The Rust `generate_context!` macro
  embeds `../dist`; a missing or half-written dist fails cargo with a
  misleading proc-macro error.
- `lint-versions` guards the versioning law: SEVEN files carry the version —
  `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`,
  `src-tauri/Cargo.lock`, `package-lock.json` (machine `X.Y.Z-tag`), plus both
  READMEs (the human release name, `v0.2.23a-alpha` spelling). Two spellings
  on purpose — never "fix" either into the other. Missing the lock files is
  the classic bump mistake (pass #151 hit it; lint-versions passing without
  them was the tell that the law had drifted).
- Layouts: `DELCC_LAYOUT` env at compile time (`tmath` default, `baseplate`,
  `wip`). i18n is shared: three locales (en-US, vi-VN, zh-CN) plus the
  `Dict` interface must all agree (`lint-i18n`).

## Repo conventions

- Commit prefixes `fix:` / `feat:` / `docs:` / `release:`, one concern per
  commit when practical.
- Docs have Vietnamese twins (`*.vi.md`) — mirror meaningful doc changes.
- `tools/verify-session-integrity.mjs` is a gate dependency; do not "clean it
  up". The unwrap gate (`tools/unwrap-bundle.mjs` +
  `scripts/test-unwrap-bundle.mjs`) is MAINTAINER-LOCAL: gitignored relay
  tooling that may exist in the maintainer's tree — it must never be
  referenced from CI or fresh-clone instructions (its path validator keeps a
  historical allowance for `tools/claude11/...` bundle paths — deliberate,
  for old relay chunks).
- Playwright-dependent suites run against an offline Vite fixture with
  system Chrome (`channel: "chrome"` — no browser downloads). The seven CI browser
  gates are `test-tmath-statement.mjs`, `test-tmath-boot.mjs`,
  `test-tmath-editor.mjs`, `test-tmath-tools.mjs`, `test-audit-mermaid.mjs`,
  `test-audit-workspace.mjs` and `test-profile-ui.mjs`. Run them sequentially
  within a checkout so shared Vite state and fixture ports do not interfere.
  The editor suite checks font loading, typing geometry and disposal ownership.
  The old solve-view suite was
  dropped in #102 (frozen at a UI long gone) — do not resurrect it blindly.
  The tools suite pre-warms its lazy chunk trees with EXPLICIT entry-file
  URLs (a browser-native extensionless import re-resolves the whole tree
  under unhashed URLs, and a cold dep-optimizer pass RELOADS the page —
  both learned the hard way in #145's CI duel).
- `todo.md`, `states.md` and the API-doc mirrors are maintainer-private; they
  are referenced, not shipped. Annotate, don't delete.

## Known platform quirks (documented, not yours to "fix")

- The maintainer's dev box uses `-j 1` and a redirected `CARGO_TARGET_DIR`
  to manage build resources. Preserve each command's exit status and diagnose
  resource failures before retrying. Other machines may choose suitable
  concurrency and cache locations.
- Rust-side behaviors recorded against the live judge (for example, literal
  `scope=` query parameters on `/submissions` and a historical 504 on an
  unscoped request) are dated observations. Preserve their source handling
  unless new contract or probe evidence justifies a change; an old observation
  does not prove the server still behaves identically.

## Cutting a release (the maintainer's word, then this)

- A tag `vX.Y.Za-alpha` targets the release commit by its FULL SHA. A historical
  short-SHA publication attempt was rejected as `Release.target_commitish is
  invalid`; using the full SHA also makes the intended source unambiguous.
- Release assets: `delcc.exe` (the release build),
  `delcc-vX.Y.Za-alpha.zip` (the same binary zipped — for hosts that block
  raw executables), `hash.txt` (`delcc.exe SHA256=<UPPERCASE HEX>`), plus
  `delcc.exe.sig` for signed automatic updates. See
  [AUTOMATIC-UPDATES.md](docs/AUTOMATIC-UPDATES.md) and
  [PUBLISH.md](docs/PUBLISH.md) for the complete signing/evidence asset contract.
- Build the frontend first, then run `cargo build --release --locked` from
  `src-tauri/` with `DELCC_LAYOUT=tmath`. The maintainer's box also uses
  `CARGO_TARGET_DIR=C:\rust-target`, `RUST_MIN_STACK=16777216` and `-j 1`;
  those resource settings are machine-specific. See [BUILDING.md](docs/BUILDING.md)
  for shell-specific syntax and the separate signing/evidence workflow.
- **A post-release fix bumps the version.** The fix-forward precedent applies
  ONLY to unreleased versions (#143 inside 0.3.45, #145-#150 inside 0.3.46);
  once the tag is public, the next defect ships as the next version (#151 ->
  0.3.47, #152 -> 0.3.48).

## Changes that need the maintainer first

License or branding changes, anything touching the official-client parity
posture (window title, version header), new dependencies, and any change to
the shipped network surface wait for an explicit maintainer decision.
