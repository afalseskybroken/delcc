# Contributing to delcc

*Tiếng Việt: [CONTRIBUTING.vi.md](CONTRIBUTING.vi.md).*

Read this before opening a PR. Contributions must preserve the project's
behavioral rules and pass the applicable checks. State which checks actually
ran and keep their exit statuses. Contributions are distributed under the
repository's [PolyForm Noncommercial 1.0.0 license](LICENSE).

## Prerequisites

- Node 22.x at least 22.13.0, or Node 24.0.0 or later, with
  `node:module.stripTypeScriptTypes`. Node 23 is outside the declared range.
  Run `node scripts/check-runtime.mjs` to check the selected runtime.
- Rust at least 1.90.0, including `rustfmt` and Clippy, plus the Tauri v2
  prerequisites for your OS. Windows builds use WebView2 and MSVC build
  tools. See [BUILDING.md](docs/BUILDING.md) for platform requirements.
- Install the committed npm dependency graph with `npm ci`; native commands
  use the committed Cargo lockfile through `--locked`. These inputs alone do
  not establish that two builds produce identical executable bytes.
- Install system Chrome for the seven offline browser suites and `cargo-audit`
  for the native advisory check. The build guide lists the current tool versions
  and optional Python/C++/debugger smoke prerequisites.

## Layouts

`DELCC_LAYOUT` selects the native build's UI layout: `tmath` is the default
parity interface, `baseplate` retains the original tab interface, and `wip`
retains an experimental home grid. The latter two share `src/main.ts`. Preserve
all affected layouts and shared dictionaries when changing common code; layout
selection alone does not prove full feature equivalence or GUI coverage.

Build the frontend before Cargo: `generate_context!` embeds `../dist`. A missing
or partially written frontend build can cause a misleading native compile error.

## The gate battery (all of it, real exit codes)

Run the supported local entry points from the repository root:

```sh
npm run check
# Include native advisory/build/test/Clippy checks when native code changes:
npm run check:native
```

The [local runner](scripts/check.mjs) is the executable list and ordering of
checks. It includes runtime capability, TypeScript, lint, incremental frontend
**and Rust** formatting, updater/profile regressions, i18n and version parity,
Markdown/session/markup/persistence/lifecycle/infrastructure suites, legacy
layouts, settings, graphs, Vite, asset closure, seven sequential offline browser
suites and npm advisory checks. Rust formatting means even `npm run check`
requires `rustfmt`; the frontend development server itself does not require Rust.
The native variant additionally runs RustSec, locked build/test and all-target
Clippy with warnings treated as errors. A failed child stops the sequence.

See [BUILDING.md](docs/BUILDING.md#test-suites) for individual commands and
prerequisites, and the [CI workflow](.github/workflows/ci.yml) for the separate
Windows/Linux, minimum-toolchain and independent native-feature checks.
Explicit native smokes run additional Python/C++/debugger cases; some are
ignored by default. A local pass does not establish those unexecuted checks,
macOS behavior, installed GUI behavior or live judge behavior.

Run browser suites sequentially within a checkout. They use offline Vite
fixtures, system Chrome, `--headless=new` and hidden child windows on Windows.
The VM suites retain their explicit `--experimental-vm-modules` flags. Preserve
noninteractive Git variables in automated child environments; do not change the
user's global authentication or launch visible windows to bypass a failed rig.

Never infer a command's exit status from a filter at the end of a pipeline.
Capture the original status immediately, or use a launcher that records it.

- `lint-i18n` requires every UI key in **en-US, vi-VN, zh-CN** and the `Dict`
  interface in `src/i18n/index.ts`.
- `lint-versions` requires all **seven** version carriers to agree:
  `package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`,
  `src-tauri/Cargo.lock`, `package-lock.json`, `README.md` and `README.vi.md`.
  Manifests/lockfiles use `X.Y.Z-tag`; the READMEs use the human release name
  such as `v0.3.64a-alpha`. Both spellings are intentional.
- Markup changes need corresponding regression coverage. `text(key, vars)`
  takes raw variables and escapes them once for HTML; direct
  `textContent`/title/ARIA setters use raw `t()` translations.
- New regression locks must be wired into CI. Vietnamese doc twins must
  preserve the same claims, limitations and verification scope as English.

Production high/critical npm advisories block the gate. The runner saves the
JSON report and passes its actual npm status to
`scripts/check-advisory-policy.mjs`; malformed/service-failure responses fail.
Low/moderate findings remain visible for review. A separate all-dependency
critical check also runs. RustSec vulnerabilities block main/PR CI and evidence
builds; maintenance notices remain visible for triage. No historical no-growth
advisory baseline is asserted.

## Commit style

Keep one concern per commit when practical:

- `fix:` — repair a defect; describe the symptom and known cause.
- `feat:` — add behavior.
- `docs:` — change documentation only.
- `release:` — prepare a version and its release artifacts.

## Doctrine digest (the short version — see SUCCESSION.md for the full text)

See [SUCCESSION.md](docs/SUCCESSION.md) for the public handoff guide.

1. **Honesty over polish.** No fake buttons, stubbed flows or silent truncation.
   Leave unfinished behavior out and state the limitation.
2. **The user's machine belongs to the user.** Windows Run uses a restricted
   LOW-integrity token to limit writes; reads and network access remain
   possible. Compilation, debugging and distributed-worker jobs retain the
   user's permissions. Native execution approvals do not establish a complete
   sandbox. Keep the actual network inventory in [SECURITY.md](docs/SECURITY.md)
   accurate, and update it in the same change when a network surface changes.
3. **Encode for the destination once.** Use raw variables with `text()` for
   localized HTML, `t()` for text/title/ARIA sinks, `esc()` for other HTML
   interpolation, and `safeUrl` for URLs. Embeds are YouTube-only; DOMPurify is
   the final markup gate.
4. **Validate local data.** Bound and validate persisted data before using it.
   An id found in localStorage does not establish ownership or authorization.
5. **Keep credentials private.** Tokens must never enter logs, commits or docs.
6. **Treat the API contract as read-only.** Do not invent endpoints. Verify
   judge calls against the
   [public OpenAPI specification](https://oj.tmathcoding.vn/api/v3/openapi.json).
   This constrains changes to the contract; documented user-authorized writes
   such as submissions remain part of the client.
7. **Preserve maintainer decisions.** Changes to license, branding, parity
   posture, dependencies or shipped network surface require an explicit
   maintainer decision. Apply an existing authorization to its stated scope.

## What lives outside this repo (private by design)

The maintainer's `todo.md`, `states.md`, API mirrors and release staging are
workspace-private. References to `../docs/api-docs.md` or
`../tools/openapi-frontend.json` describe that optional local material. A fresh
clone is not expected to contain it. Use public source/history/docs and the
public OpenAPI specification; annotate a private reference rather than deleting
its historical context. Never publish credentials or signing material as part
of a handoff.

## Cutting a release

A release needs the maintainer's instruction. Version the intended source and
run its applicable gates before building and recording artifact evidence. Tag
`vX.Y.Za-alpha` at the **full source commit SHA**. Preserve an existing public
release's bytes; a post-release defect ships under a new version. Fix-forward
within the same version applies only before release.

The portable asset set includes `delcc.exe`, the identical executable in
`delcc-vX.Y.Za-alpha.zip`, `hash.txt` containing
`delcc.exe SHA256=<UPPERCASE HEX>`, and the matching detached update signature
`delcc.exe.sig`. Include the build record, check results and toolchain record
required by the release procedure. Calculate separate full SHA-256 values for
the final executable and archive. See
[RELEASE-VERIFICATION.md](docs/RELEASE-VERIFICATION.md) for production, signing,
source matching and download verification.

The manual build-evidence workflow creates artifacts; it does not publish a
Release. Its separate signing and provenance jobs need their own successful
results. Keep the signing key outside Git. An updater signature is distinct from
Windows Authenticode, GitHub provenance and independent reproducibility. See
[AUTOMATIC-UPDATES.md](docs/AUTOMATIC-UPDATES.md) for the opt-in user flow.

## Pull requests

Describe what changed and why, the exact source/check scope and actual results,
plus a SECURITY.md update when the network surface changes. Keep dated audit
findings and link their superseding repairs. PRs adding telemetry, analytics,
forced updates or undocumented endpoints violate the project's standing rules.
