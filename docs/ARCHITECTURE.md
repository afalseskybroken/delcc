# ARCHITECTURE.md — how delcc is put together

*Tiếng Việt: [ARCHITECTURE.vi.md](ARCHITECTURE.vi.md).*
Read [README.md](../README.md), then [SECURITY.md](SECURITY.md). Source paths
below are relative to the repository root. This describes unreleased
0.3.64-alpha source. Dated pass notes and previously released binaries do not
establish current live end-to-end verification.

## Big picture

Tauri v2 hosts a TypeScript frontend in a system webview. Rust owns native HTTP
proxy commands, secure storage, execution, dialogs and window operations. The
core UI uses vanilla TypeScript, templates and hash routing. The tools panel
also lazily mounts React-based Excalidraw, the Hexcanvas web component and the
vendored AGE graph editor. React and their transitive packages are real lockfile dependencies.
View and tool lifetimes have explicit disposal paths.

## Boot modes and the trees

DELCC_LAYOUT selects a compile-time layout: baseplate is the original tab UI,
wip the earlier home grid, and tmath the current parity lane in src/tmath/.
The default is tmath; the older layouts require explicit selection. Profile
content and external link handling live in profile-content.ts and profile-links.ts.
Native regression suites live separately from their production modules in
cph_tests.rs, debug_tests.rs and network_tests.rs. Module names remain stable.
Browser fetch can set custom headers when the server permits CORS. Browsers lack
the Tauri native proxy, DPAPI and CPH; custom headers alone do not require Tauri.

## Transport — src/lib/transport.ts

Ordinary JSON API requests prefer Rust api_fetch and otherwise use browser
fetch. Submission-list streams use submission_stream_start/stop with a bounded
ReadableStream browser fallback in src/lib/substream.ts. The legacy verdict
helper shares transport instead of directly opening a separate fetch stream.
The stream is a bell; REST refresh supplies authoritative rows. Scope identity
includes contest participation and health belongs to the relevant consumer.
Browser parsing bounds are 64 KiB/line, 256 KiB/frame and 64 data lines/frame;
cancellation tears down reader/request. Native registry/idle bounds are separate.
Synthetic transport tests do not prove live server behavior or actual Tauri IPC.
Public-profile HTML reads and update checks have separate native commands; SECURITY.md
also inventories remote images and embeds.
Optional automatic updates use src/lib/app-updates.ts and src-tauri/src/updates.rs.
See [AUTOMATIC-UPDATES.md](AUTOMATIC-UPDATES.md) for consent, signing and exit lifecycle.

## API — src/lib/api.ts

Typed wrappers preserve judge endpoints and payloads. ApiError keeps status and
human-readable errors. X-Client-Version comes from the judge's
client-releases/current feed, distinct from delcc's package version. Auth
normalizes numeric timing values on ingress and uses refresh/session guards.
Workspace-private API mirrors cited in old notes are local/historical evidence;
a clean public clone cannot assume those files exist.

## Identity — src/lib/profiles.ts, src/lib/google.ts

Profiles hold account metadata and optional quick-login credentials. Restored
authentication is checked against its identified user before binding; stale
async work must pass the current lifecycle/session guard. Google login uses
server-mediated PKCE. Bootstrap/self-view details merge without discarding a
field just because one response omits it.

Avatar hashes can come from validated API fields or anonymous public profiles
read through site_fetch (src/tmath/avatars.ts), with validation/cache and letter
fallback. The owner-only Gravatar observation dated 2026-10-25 was specific to
that surface and run, not a universal rule that others never have avatars.

## The tmath shell — src/tmath/app.ts

Hash-routed views compose templates, wiring and disposers. Navigation generations
and alive/session checks stop stale work publishing into newer views. Editors
retain language drafts and unsaved edits through explicit state paths. Statement
and About content use markdown/KaTeX followed by sanitization. HTML interpolation
uses text(key, rawVars), escaping once; direct textContent/title/ARIA sinks use t().
Submission lists use a stream bell plus REST and polling fallback. Three locales
(en-US, vi-VN, zh-CN) are checked against Dict by scripts/lint-i18n.mjs.

## CPH — the local runner

src-tauri/src/cph.rs runs bounded local cases; src/tmath/solve.ts owns the UI.
Windows Run uses the restricted LOW-integrity launcher and labeled directory.
Compile, debug and the standalone Node worker run at the user's privilege.
Production Run/Compile require process-local native consent before source work;
without an approval host, non-Windows production refuses them. Integration
fixtures explicitly grant their own test state. This is not a network sandbox.
A registered job owns Stop/cancel; detection requires an actual version response;
output is capped per stream. Windows Job Object memory limits are default-on
via job-mem-cap. Feature-disabled builds must compile too. A poll interval is
not a universal 15 ms tree-cleanup guarantee. Current tests live in Rust modules;
removed tools/claude11 harnesses are historical recipes, not executable gates.
File-I/O cases use a fresh per-case run directory. Input/output names come from
validated problem metadata; input bytes are written before execution and output
bytes are read with a cap. These temporary files do not emulate an unrestricted
filesystem or change the judge's submission contract.

## Data at rest

Windows secure-store stores auth/profile secrets as DPAPI-protected blobs under
%APPDATA%\vn.delcc.app\secure\*.bin. Tokens cross IPC and reside in memory while
used. Browser development has a plaintext fallback. Bounded legacy-profile
migration precedes modern projection for every layout. Legacy plaintext is
removed only after secure publication succeeds and retained for recovery on
failure. Optional saved-password vault entries use AES-GCM with a lock-derived
key; a lock hash alone does not encrypt storage. Drafts/preferences/filters also
use localStorage; CPH creates temp files. Case load/import/export is bounded to
40 cases and accepts empty stdin. There is no SQLite store.

Contest recovery in src/lib/submission-intents.ts stores the exact original
payload under an immutable UUID; server receipt lookup and a confirmed retry
reuse that identity. Public/homework submissions instead use
src/lib/submission-uncertainty.ts and the dedicated submission_warning_get/put
commands in src-tauri/src/submission_warnings.rs. Their per-owner warning store
holds only owner/context/problem, attempt UUID and time, bounded to 32 records
and 64 KiB. It contains no source, language, credentials or replay payload.
There is no documented receipt lookup for these scopes and no automatic replay.

Windows with secure-store keeps warning metadata in DPAPI blobs. Other native
builds deliberately select a bounded plaintext metadata store with private OS
permissions. A recognized native context with an unavailable bridge refuses
warning/contest-store operations instead of selecting browser localStorage.
Storage failure blocks a new public/homework dispatch; ambiguous outcomes retain
the warning until explicit acknowledgement or a definite completion. The
owner-wide manager remains available on Submissions when its history feed fails.
See [SECURITY.md](SECURITY.md) and
[the uncertainty assessment](ASSESSMENT-2027-01-01-UNCERTAINTY.md) for storage and
restart/platform proof limits.

## Verification gates

[BUILDING.md](BUILDING.md) and [CONTRIBUTING.md](../CONTRIBUTING.md) list current
runtime/version/i18n, markup, markdown, session, shared/frontend/graph/infra,
build/asset-closure, browser and locked native gates. Build Vite before cargo
because Rust embeds dist. Read actual exit codes. Production npm policy fails
on high/critical advisories and unavailable/malformed reports; dated advisory
counts are not a baseline. A CI target declaration needs a run before it proves
that target. Removed scratch harnesses do not count as present tests.

## Methodology

Keep contracts/source, synthetic tests, live IPC/network and released-binary
provenance separate. Record corrections beside historical claims. One passing
gate does not prove the others. See [RELEASE-VERIFICATION.md](RELEASE-VERIFICATION.md)
for the distinction between update signatures, Windows publisher signing and
source/build evidence.

Execution consent lives in src-tauri/src/execution_consent.rs; updater tests in
src-tauri/src/update_tests.rs. Source execution and toolchain changes fail closed
without a native approval host. Optional deferred media lives in
src/tmath/remote-media.ts and is applied before remote sources enter the DOM.
