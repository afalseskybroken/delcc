# BUILDING.md — toolchains, platforms, release gates

*Người dùng Việt Nam? Xem [BUILDING.vi.md](BUILDING.vi.md).*

delcc targets the platforms supported by Tauri v2. Windows x64 is the
maintainer's desktop platform. Hosted CI also exercises Linux builds, unit
tests, Clippy and the Python/Rust debugger fixtures. The platform notes below
identify the remaining runtime coverage gaps.

## Prerequisites

| Tool | Version | Notes |
|---|---|---|
| Node.js | 22 LTS ≥ 22.13.0 or ≥ 24.0.0 | Gates use `node:module.stripTypeScriptTypes`; check with `node scripts/check-runtime.mjs` |
| npm | bundled with Node | |
| Rust | ≥ 1.90.0 | `rustup` recommended |
| Platform webview | see below | Tauri uses the system webview |
| Native build tools | VS C++ Build Tools on Windows, Xcode CLT on macOS, build-essential on Linux | Required by the Rust/Tauri native build |
| CPH toolchain | C/C++ compiler or Python for the selected language | Detected from PATH or a configured executable at runtime |

Platform webview notes:

- **Windows**: WebView2 Runtime (preinstalled on Win11; the Tauri bundler can
  download it). Rust toolchain: `x86_64-pc-windows-msvc` is the proven host
  (VS Build Tools with C++ workload). A GNU host may link but is untested.
- **macOS**: WKWebView, ships with the OS. Xcode CLT for the linker.
- **Linux**: `webkit2gtk-4.1` + dev packages (`libgtk-3-dev`, `libayatana-appindicator3-dev`,
  `librsvg2-dev`, patchelf) — standard Tauri v2 prerequisites.

## Frontend only (no Rust needed)

```
cd delcc   # the clone directory is named after the repo
npm ci
npm run dev      # Vite dev server; API access requires server CORS permission
npm run build    # tsc + vite → dist/
```

Plain-browser mode uses `fetch` and can send custom headers when the server
allows them through CORS. It has no Tauri bridge, DPAPI, native HTTP proxy or
CPH runner. API access depends on the server CORS policy.

Browser development stores login credentials unencrypted in that browser profile.
Use synthetic or test accounts. This is distinct from the desktop's secure store;
a native storage failure does not authorize plaintext fallback. Remote images and
embeds can disclose network metadata to their hosts when automatically loaded.
Settings offers manual media loading; it is off by default and existing choices
are preserved. See [the assessment follow-up](ASSESSMENT-2027-01-01-W4.md).

## Full build (Tauri)

```
cd delcc   # the clone directory is named after the repo
npm ci
npm run tauri dev     # dev shell with hot reload. Stop it before building.
npm run tauri build   # release bundle; targets: "all" (see src-tauri/tauri.conf.json)
```

On the maintainer's Windows box, Cargo output is redirected outside the tree:
`$env:CARGO_TARGET_DIR='C:\rust-target'` in PowerShell. That location is optional
on other machines. Shared output can be overwritten by another checkout; record
the source SHA/layout/features and copy an owned artifact before another build.

Bundle outputs per platform: Windows → MSI (WiX) + NSIS installer;
macOS → .app/.dmg; Linux → .deb/.appimage. `productName: delcc`,
identifier `vn.delcc.app`. These are configured bundle targets, not evidence that
each installer has been built and tested. The identifier contributes to both
webview storage and Tauri application-data paths. On Windows, native secure
blobs use `%APPDATA%\vn.delcc.app\secure`, separate from webview localStorage.
Changing the identifier can strand stored profiles/tokens/preferences; it needs
a migration decision.

### Windows specifics (proven path)

1. Install VS Build Tools (C++ workload) + Rust MSVC + Node.
2. `npm ci`, then `npm run tauri build`.
3. The first Cargo build downloads and compiles the locked dependency graph;
   expect minutes and **verify the real exit code**. See the warning in
   [AGENTS.md](../AGENTS.md#build-and-gate-discipline). A build that
   "succeeds" with an invalid version string is a false
   positive from a pipe-eaten exit. This happened once; it is documented so it
   does not happen twice.

### macOS / Linux runtime coverage

- Public/homework submission uncertainty uses dedicated native metadata commands.
  Windows with `secure-store` keeps DPAPI; other native builds use bounded
  plaintext JSON under application data with private OS permissions. This is an
  explicit compile-time choice, not fallback after a storage failure. Credential
  and exact-source contest recovery retain their DPAPI requirement. Native
  metadata lifecycle, installed restart and macOS GUI behavior need their own
  platform receipts; a successful build does not establish those results. See
  [the uncertainty assessment](ASSESSMENT-2027-01-01-UNCERTAINTY.md).
- Dated hosted Linux runs have passed locked builds, unit tests, all-target
  Clippy and Python 3.12 producer/Rust consumer fixtures. The
  [December 6 record](PF04-PF06-08-VERIFICATION-2026-12-06.md) and
  [January 1 intent assessment](ASSESSMENT-2027-01-01-INTENTS.md) identify their
  source/run scope. They do not establish results for later dirty source.
- Interactive CPH and GUI lifecycle behavior on Linux, macOS execution, and
  broader Unix descendant cleanup remain separate verification work. The Unix
  runner uses process groups and readiness polling. The Windows Job Object
  memory cap applies on Windows and is enabled by default in Cargo.
- Bundle signing/notarization (macOS) is unconfigured. Gatekeeper can block
  unsigned builds; this repository does not claim a verified macOS installation.

## Choosing a layout (compile-time)

The layout is baked into the binary at build time — it is **not** a runtime
setting. The Rust shell reads the `DELCC_LAYOUT` environment variable when
`cargo` compiles (`src-tauri/src/main.rs`, `option_env!`), and `src/main.ts`
boots whichever layout the shell reports:

```
DELCC_LAYOUT=tmath npm run tauri dev      # parity lane (the one users run)
DELCC_LAYOUT=baseplate npm run tauri dev  # original tab UI (explicit selection)
DELCC_LAYOUT=wip npm run tauri dev        # early original-UI iteration
```

Same for release builds: `DELCC_LAYOUT=tmath npm run tauri build`. Omitting the
variable builds **tmath**. PowerShell form: `$env:DELCC_LAYOUT="tmath"` before
the build. The default `tmath` window title is `delcc`. Other layouts use
`delcc — custom frontend`. A custom title takes precedence.

## Test suites

`npm run check` runs the frontend/infrastructure gates, Vite and asset closure,
all seven offline browser suites in sequence, and both npm advisory policies.
It also checks the selected Rust formatting scope, so Rustfmt must be installed.
`npm run check:native` adds locked native build/test/Clippy and RustSec; install
`cargo-audit` 0.22.2 with `cargo install cargo-audit --version 0.22.2 --locked`
first. Set this box's CARGO_TARGET_DIR and build concurrency before the native
command. CI separately covers its minimum-toolchain/platform/feature matrix and
opt-in native smokes. A failure stops the local sequence with its real status.

| Suite | Command |
|---|---|
| Type check | `npx tsc --noEmit` |
| Source lint and incremental formatting | `npm run lint` and `npm run format:check` |
| Automatic update lifecycle | `node --test scripts/test-app-updates.mjs` |
| Profile links and opt-in update settings | `node scripts/test-profile-ui.mjs` — offline Vite fixture, system Chrome |
| Node runtime | `node scripts/check-runtime.mjs` |
| Infrastructure regressions | `node --test scripts/test-audit-infra.mjs` |
| Shared auth/storage/streams | `node --experimental-vm-modules scripts/test-audit-shared.mjs` |
| Frontend lifecycle/data | `node --experimental-vm-modules scripts/test-audit-frontend.mjs` |
| Legacy case ownership and Settings | `node scripts/test-legacy-ui.mjs` and `node scripts/test-settings-ui.mjs` |
| Workspace, homework and community state (offline browser) | `node scripts/test-audit-workspace.mjs` — extracted production functions, system Chrome |
| Graph regressions | `node scripts/test-audit-frontend-graph.mjs` |
| Bundle closure | `node scripts/test-dist-closure.mjs` — after build |
| i18n key drift (3 locales + Dict interface) | `node scripts/lint-i18n.mjs` |
| Version consistency (manifests + README release names) | `node scripts/lint-versions.mjs` |
| Recorded font/notice bytes and locked archive | `node scripts/check-font-provenance.mjs`; add `--dist` after build to check delivery. Covers the manifest entries, not unresolved historical authorship or regeneration. |
| Markdown statement rendering | `node --experimental-vm-modules scripts/test-tmath-md.mjs` |
| Session integrity | `node --experimental-vm-modules tools/verify-session-integrity.mjs` |
| Security markup | `node --test scripts/security-markup.test.mjs` |
| Statement renderer (browser) | `node scripts/test-tmath-statement.mjs` — offline Vite fixture, system Chrome |
| CSP boot gate (browser) | `node scripts/test-tmath-boot.mjs` |
| Monaco font loading and typing geometry (browser) | `node scripts/test-tmath-editor.mjs` |
| Tools panel lifecycle (browser) | `node scripts/test-tmath-tools.mjs` |
| Mermaid/KaTeX compatibility (offline browser) | `node scripts/test-audit-mermaid.mjs` |
| Dependency advisories | `npm audit --omit=dev --audit-level=high` — block production high/critical; see policy below |
| Rust unit tests | `cargo test --locked` in `src-tauri/` |
| Rust lints | `cargo clippy --locked --all-targets -- -D warnings` — warnings are failures |

The advisory policy blocks production high/critical findings; low/moderate remain
reviewable. The gate captures
`npm audit --omit=dev --audit-level=high --json`, then passes its output path and
actual exit status to `scripts/check-advisory-policy.mjs`. Service failures or
incomplete reports fail the gate. A second `npm audit --audit-level=critical`
also blocks critical findings across development dependencies. This is not a
no-growth baseline or a claim that current advisories are absent. When the
advisory service is unreachable, current status is unverified.

The pass #75 and 2026-10-25 machine notes below are dated history, not results for the current checkout. Removed `tools/claude11/verify/*` paths are not executable current gates.

Pass #75 note: the former auxiliary rows (transport-probe, CPH stop-semantics
scratch recipe, solve-jsdom) lived under `tools/claude11/verify/` — that lane
payload was removed; the i18n linter was vendored to `scripts/i18n-lint.mjs`
(wrapped by `scripts/lint-i18n.mjs`). The transport-probe harness was already
rotted (0/6 — its VM fixture rejected transport.ts's `import "./applog"`).

Historical environment caveat (2026-10-25, that machine/run): spawned
MinGW-g++ binaries segfault and PATH `python3` is a Store stub, so cph tests
needing a real g++/python fail here. The stop-semantics suite is immune
(rustc-built fixture). A red result is not a code regression until you have
ruled out the box.

## Opt-in native debugger verification

The default Rust suite leaves real toolchain and interactive-desktop smokes
ignored. On Windows, select installed tools by absolute path, put the matching
GDB on PATH, and run serially with an outer timeout (for example, a three-minute
CI step). Do not interpret the default ignored count as runtime evidence:

```powershell
$env:DELCC_TEST_CPP = 'C:\path\to\g++.exe'
$env:DELCC_TEST_PYTHON = 'C:\path\to\python.exe'
# From src-tauri, with DELCC_LAYOUT=tmath and a valid frontend dist:
cargo test --locked cph::tests::production_ -- --ignored --test-threads=1
cargo test --locked production_pdb_locals_wire_boundaries_smoke -- --ignored --test-threads=1
cargo test --locked native_debugger_consent_cancel_smoke -- --ignored --test-threads=1
cargo test --locked restricted_run_environment_smoke -- --ignored --test-threads=1
```

The first command includes isolated idle/active GDB/PDB shutdown fixtures. They
exercise the same helper called by application Exit, observing process death,
directory cleanup and ownership release; they do not deliver a GUI exit event.
The native_debugger_consent_cancel_smoke command briefly displays and automatically dismisses an owned Windows
consent prompt; run that command on an interactive desktop. The environment smoke
checks that a restricted Python child loses a synthetic secret while retaining
SYSTEMROOT, and that the parent environment remains intact. Producer regressions are also
available from the repo root with Python 3.12+:
`python tools/audit-pdb-repros-2026-12-02.py`. CI runs that producer suite and
the Rust producer/consumer smoke on Windows and Linux; hosted success must be
checked separately from local Windows results.

Both native CI jobs also run
`cargo test --locked production_gdb_start_step_nonzero_exit_stop_smoke -- --ignored --test-threads=1`
with a three-minute outer deadline. The fixture requires an absolute C++ compiler
path and its sibling GDB; it grants approval only to that exact debugger path in
its fresh test state. This tests real startup, a step, exit code 7 and Stop without
opening native dialogs or changing the production approval policy.

`cargo test --locked production_pdb_ -- --ignored --test-threads=1` selects the
Python-only wire and production-I/O smokes, including exit status and final diagnostics. Both Windows and Linux CI run this
filter with an absolute Python path and a three-minute outer deadline. Assertions
cover real progress under wrong-nonce noise, bounded flood output, control-EOF
cleanup, stolen-command timeout/recovery and partial control-output recovery.
The partial-output fixture exercises short, repeated and over-256-KiB prefixes,
plus a noisy `repr` before a locals reply, followed by verified Stop cleanup.
Producer/consumer regressions retain the whole-reply wire refusal boundaries.
The command-theft fixture deliberately waits for the 30-second production
deadline. Leading separators and complete-line writes address avoidable framing
failures; they do not guarantee atomic writes or isolate hostile code sharing
the Python process.

## Release ritual

1. Update all seven version files **before** running the gates and building.
   For example, the release tag `v0.3.62a-alpha` corresponds to machine version
   `0.3.62-alpha` in `package.json`, `package-lock.json` (both root positions),
   `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` (the app package), and
   `src-tauri/tauri.conf.json`. Both README headings use the release tag.
2. Run the gates, build fresh frontend assets before Rust and record the full
   source commit, toolchain, layout and checks in the maintainer ledger.
3. Stage `delcc.exe`, a versioned ZIP containing that same executable as its only
   entry, and `hash.txt` containing `delcc.exe SHA256=<UPPERCASE HEX>`. The ZIP
   for the example above is `delcc-v0.3.62a-alpha.zip`. Signed portable updates
   also require `delcc.exe.sig`; use the isolated main-only signer and verify the
   detached signature against the final executable and version. Keep its private
   key out of source, general build jobs and artifacts.
4. Record the SHA-256 of each final file and publish the ZIP checksum separately
   in release notes or asset metadata. Preserve the source manifest, build record
   and provenance assets when using the evidence workflow. Follow
   [release verification](RELEASE-VERIFICATION.md) and
   [publishing](PUBLISH.md) for the complete artifact contract, exact-source
   checks and publisher/reproducibility limits. Update signing does not provide
   Windows Authenticode or independently reproducible builds.

## CI target and feature coverage

CI declares Windows default build/test/clippy, no-default checks and independent
custom-protocol, fonts-enum, job-mem-cap and secure-store feature checks. Linux
installs explicit Tauri desktop prerequisites and runs locked build, unit tests
and all-target Clippy. A successful hosted run proves those commands for that run;
editing CI on Windows does not establish Linux execution or broader Unix sandbox
behavior. See [RELEASE-VERIFICATION.md](RELEASE-VERIFICATION.md) for the manual
build, isolated signing and provenance workflow.

See [automatic updates](AUTOMATIC-UPDATES.md) for the opt-in setting, signed portable assets and exit-time installation.

## Incremental formatting and source execution — 2026-12-31

Formatted source uses LF through `.gitattributes`, including fresh Windows
checkouts with `core.autocrlf=true`. Keep the vendor and signed-fixture byte
exceptions; changing global Git settings is unnecessary.
An existing checkout may retain old CRLF bytes until those files are rewritten;
`npm run format` applies the checked style to its listed files.

Run `npm run format:rust:check` with Rustfmt installed. The explicit entry list
currently contains updates.rs, execution_consent.rs, toolchain_path.rs and
submission_warnings.rs; Rustfmt also follows their declared modules, including
update_tests.rs. The list in package.json is authoritative, not a whole-tree formatting
claim. Windows and Linux CI install rustfmt explicitly. Browser test launchers
use --headless=new and hidden child consoles; automated Git children suppress
credential prompts while preserving the caller environment.

Production Run and compile-only require Windows native approval before source
work. Other platforms refuse without a dialog host. Toolchain integration
fixtures explicitly authorize their own test state, so Linux CI can still test
runner internals. The optional native consent cancellation smoke briefly opens
a system prompt and is intentionally excluded from unattended local runs.
