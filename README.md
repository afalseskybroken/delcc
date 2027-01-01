# delcc — an independent, inspectable client for TMATH

> *"and in that light, I find deliverance"*
[![CI](https://github.com/afalseskybroken/delcc/actions/workflows/ci.yml/badge.svg)](https://github.com/afalseskybroken/delcc/actions/workflows/ci.yml)

Not TMATH's work. delcc is an independent desktop client for the TMATH
competitive programming judge (`oj.tmathcoding.vn`), built because the official
client is closed-source and some of its users wanted one they could read, audit,
and fix. Judge operations use the documented API; additional requests support
profile media and GitHub updates. There is no telemetry or analytics. Every network call is listed
in [SECURITY.md](docs/SECURITY.md); that list is the contract.

*Người dùng Việt Nam? Xem [README.vi.md](README.vi.md).*

## Documentation map

| Doc | What it holds |
|---|---|
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the pieces fit: transport, identity, the tmath shell, CPH runner, methodology |
| [BUILDING.md](docs/BUILDING.md) | Toolchains, per-platform build notes, test suites, release ritual |
| [SECURITY.md](docs/SECURITY.md) | The complete network surface, data-at-rest inventory, known gaps |
| [SUCCESSION.md](docs/SUCCESSION.md) | The maintainer handoff: read order, non-negotiables, how to take over |
| [DISTRIBUTED.md](docs/DISTRIBUTED.md) | Helping with compute or code via PRs — the worker, the doctrine, the anti-botnet checklist |
| `todo.md` / `states.md` | The ledger — every pass since the beginning, and current feature state *(maintainer-private, deliberately not in the public repo — see [PUBLISH.md](docs/PUBLISH.md))* |
| [CONTRIBUTING.md](CONTRIBUTING.md) | How to build, gate, and land a change — commit prefixes, the test battery, doctrine digest |
| [AGENTS.md](AGENTS.md) | Standing instructions for coding agents working on delcc |

## The trees (layouts)

delcc boots one of three layouts (`src/main.ts`):

- **tmath** (`src/tmath/`) — the parity lane, the one users run. Mirrors the
  official client's structure so switching between them costs nothing.
- **baseplate** (`src/main.ts`) — the original stable tab UI; explicitly selectable.
- **wip** (`src/main.ts`) — early original-UI iteration, kept for reference.
  A fully original tree is anticipated; see SUCCESSION.md.

## Quick start

```
cd delcc              # the clone directory is named after the repo
npm ci
npm run dev          # frontend only, plain browser
npm run tauri dev    # full desktop shell (needs Rust — see BUILDING.md)
npm run tauri build  # release bundle (MSI/NSIS on Windows)
```

The default layout is `tmath`. The older `baseplate` and `wip` layouts require
an explicit `DELCC_LAYOUT` selection. Settings offers optional
[automatic updates](docs/AUTOMATIC-UPDATES.md), disabled by default.

Browser fetch supports custom headers within server CORS policy. The desktop
shell adds the native proxy, DPAPI storage and local CPH runner. Full gates/build
require Node 22 LTS ≥ 22.13.0 (or Node ≥ 24.0.0), plus Rust ≥ 1.90.0. Platform caveats:
[BUILDING.md](docs/BUILDING.md).

Local Run, compilation/syntax checks, debugging and toolchain registration
currently require Windows native approval. Linux and macOS builds can use the
judge and offline UI, but these execution and toolchain changes refuse when
their native approval host is unavailable. Linux CI explicitly authorizes its
own internal fixtures; passing those tests does not enable production execution.

## Verify a download

Before running `delcc.exe`, compare its full SHA-256 with `hash.txt` for that exact release. A matching hash establishes byte agreement with that record; it does not authenticate the publisher. Windows publisher signing (Authenticode) is not configured. Current source verifies detached updater signatures; the December 11 `v0.3.62a-alpha` download predates that support and has no update signature. See [release verification](docs/RELEASE-VERIFICATION.md) for commands and the limits of source/build evidence.

## What works (v0.3.64a-alpha)

This heading describes unreleased source. The prerelease verified on January 1,
2027 is v0.3.63a-alpha; see its [release receipt](docs/RELEASE-2027-01-01.md).
The [new assessment follow-up](docs/ASSESSMENT-2027-01-01-W6.md) records the
subsequent source repairs and remaining work. Existing release assets are unchanged.
Review [older local testcase expectations](docs/TESTCASE-EXPECTATIONS.md) before
reusing saved blank answers for scoring.

Login (+ Google flow) → contests → workspace → problem → submit → verdict
poll; rankings, submissions filters, account, settings; local CPH
compile/run with per-case limits; multi-profile quick-login with silent
refresh; i18n (EN / VI / ZH). Errors surface as human text per status —
never a bare code.

Offline tools (local-only, nothing leaves the machine): calculator with an
f(x) plot — wheel/pinch/buttons zoom, drag pan, constant-size axis numbers;
bytes & encodings with a real hex editor whose column auto-separates every
2 hex chars as you type; the graph tab (algorithm graph layout) with
wheel-zoom, two-finger pan, and a one-click reset — node dragging stays
world-correct at any zoom; and a persistent sketch (Excalidraw).

## Contract (read-only)

The API surface is read-only from delcc's side — the app never invents
endpoints. The human checklist and its machine mirror live in the maintainer
workspace (private by design); the public canon is the judge's live spec:

- `https://oj.tmathcoding.vn/api/v3/openapi.json` — the judge's own OpenAPI document, public
- `../docs/api-docs.md`, `../tools/openapi-frontend.json` — private mirrors of it (maintainer workspace)
- `../delcc/index.html` — PoC reference (kept, not imported)

## Theming
Unthemed on purpose. `src/app.css` is the guest-themer lane
(Claude Sonnet 5.5) — structure stays, palette is theirs.

## Audits

Independent LLM auditors sweep the tree; findings are adjudicated against
source and fixed before release. The honest history — including what each
auditor missed and the standing disclosures — lives in
[docs/AUDITS.md](docs/AUDITS.md).

## Notices

- **Graph editor credit (pass #109).** The graph tab is an offline embed of
  **[Another Graph Editor](https://github.com/anAcc22/another_graph_editor)** (MIT) —
  the same app the official client's graph tool loads ("Đang mở Another Graph Editor…").
  Vendored at a pinned upstream commit with its service-worker disabled; credited in
  [docs/THIRD-PARTY-NOTICES.md](docs/THIRD-PARTY-NOTICES.md). The pass #108 cytoscape
  wrapper was retired by this swap (its chunk went unused glue once the real source
  was identified).
- **Sketch credit (pass #112).** The sketch tab mounts **[Excalidraw](https://github.com/excalidraw/excalidraw)** (MIT) — the library the official client’s Vẽ nháp loads — as a lazy React component inside the tools panel; the scene persists locally. Credited in [docs/THIRD-PARTY-NOTICES.md](docs/THIRD-PARTY-NOTICES.md).
- **Not TMATH's work.** delcc is an independent community client; "TMATH" and
  the official client belong to their respective owners. delcc ships no official
  code or assets (the API it calls is documented and public). The pass #135 window
  icon was briefly the official client's own mark and was REVERTED in pass #137
  (wave-5 M2): delcc's own icon is back, and the extracted set survives only as a
  private archive outside the repository.
- **Design parity, stated plainly.** delcc is essentially 100% free of
  closed-source code. The `tmath` UI layout deliberately follows the official
  client's design language — under a ported-honesty rule: our own
  implementation, carved observations consulted for parity questions, no
  official source or asset anywhere in the tree (the brief pass #135 icon exception
  was reverted in pass #137 per wave-5 M2).
- **The X-Client-Version shim — disclosed, and load-bearing.** The judge
  426-gates any client whose version string is older than the official release
  feed's `required_version`, and delcc is not on that feed: reporting its own
  version would hard-brick every submission. delcc therefore reports the newest
  version published on the same public feed the official client reads
  (`src/lib/api.ts`, `syncClientVersion`). oj.tmathcoding.vn publishes **no
  Terms of Service** (verified 2026-10-29) — with no contract to satisfy, this
  shim is what makes an independent client possible at all. It is disclosed
  here, in the code where it lives, and in SECURITY.md; concealing it is what
  the honest-client doctrine would forbid, not the shim itself.
- **Contests and proctored exams**: do not use delcc in any graded, ranked,
  proctored, or otherwise monitored contest unless the contest operator
  explicitly allows third-party clients. The official client ships
  exam-proctoring machinery (clipboard, fullscreen, lock); delcc deliberately
  ships none — read that as a boundary, not an invitation.
## License

**PolyForm Noncommercial 1.0.0** (`SPDX: PolyForm-Noncommercial-1.0.0`, full
text in [LICENSE](LICENSE)) — chosen deliberately, not by default:

- **You may**: use it, study it, modify it, redistribute it, run it anywhere —
  for any *non-commercial* purpose. School, club, personal, judge-community
  use: all fine, no permission needed. PolyForm is written for software and
  includes an explicit **patent grant** (the CC license this replaced had none).
- **You may not**: commercialize it (sell it, bundle it into a paid product,
  run it primarily for commercial advantage).
- **Honest difference from the old CC BY-NC-SA 4.0**: PolyForm NC has **no
  ShareAlike clause** — a fork is not forced to publish its changes (it must
  stay non-commercial and carry this license's notices, but it may keep its
  code closed). The non-commercialization constraint — the project's actual
  identity — is unchanged; the forced-openness of forks is a trade documented
  here rather than hidden. If the project ever needs a free-for-noncommercial +
  closed-fork-excluding combination again, the planned revisit is the Fair Core
  License family.
- **Honest framing**: this is *source-available*, not OSI open source — the OSI
  definition forbids field-of-use limits, and the no-commercialization limit is
  the point here.
- **Escape hatch**: copyright remains with the maintainer(s), who may relicense
  future versions; contributions are accepted under the same license.

Required Notice: Copyright afalseskybroken and delcc contributors (https://github.com/afalseskybroken/delcc)

## Versioning (His scheme — LLMs, read this before touching versions)
`v[BREAKING].[NON_BREAKING].[TWEAK][MATURITY]`
- `BREAKING` stays **0 until the first Stable release** — do not bump it to 1 before then.
- `MATURITY`: `a` = alpha, `b` = beta, nothing = stable. Other suffixes come later.
- Example: `v0.2.1a` = still pre-stable, 2nd non-breaking wave, 1st tweak, alpha.
- **Two spellings on purpose** (LLMs: do not "fix" either into the other):
  - Human-facing release name carries the scheme verbatim: `delcc-v0.2.1a-alpha`
    (the trailing `-alpha` is the channel tag on the artifact folder/zip).
  - Machine fields (package.json / Cargo.toml / tauri.conf.json) require strict
    semver, so they carry `0.2.1-alpha` — same version, maturity spelled out.
    Cargo REJECTS `0.2.1a-alpha` outright; a build that "succeeds" with it is a
    false positive from a pipe-eaten exit code.
- Release ledger lives in `todo.md` (pass entries) and `../ship-staging/`.
