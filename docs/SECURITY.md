# SECURITY.md — the honest-client contract

*Người dùng Việt Nam? Xem [SECURITY.vi.md](SECURITY.vi.md).*

delcc's promise is simple: **you can read everything it does.** This file is the
auditable summary. If the code and this file disagree, one of them is a bug —
file it, and fix whichever is wrong.

This describes **0.3.64-alpha source**, including unreleased changes. It is not
the [v0.3.63a-alpha executable](RELEASE-2027-01-01.md). Source review, automated
fixtures, historical observations and published bytes have separate evidence.

## Scope posture — current source and historical policy

- This repository documents implemented source behavior. Direction decisions of consequence are
  made off-repo; they arrive here as ordinary commits like any other change.
  Every behavior that exists is auditable in this tree; planned behavior is
  not documented here until it exists.
- delcc speaks only the judge's public, documented API. If the official spec
  grows new surfaces, support is added under the same rules as everything
  above: no invented endpoints, no telemetry, escape-first rendering, and any
  new network call updates this file in the same commit.
- **The attestation line:** if the judge's protocol ever carries a claim about
  client integrity or lockdown state, delcc reports its true state and never
  asserts a level it does not hold. Where attestation is graded, delcc states
  its level honestly and lets the server weigh it; any such reporting is
  disclosed in this file before it ships.
- The exam flag controls display affordances, including a badge and collapsible
  countdown; it does not establish client-integrity attestation or lockdown.
  The README's warning stands: delcc is not for graded,
  ranked or proctored contests.

## Network surface in 0.3.64-alpha source

| Destination | When | Why |
|---|---|---|
| `oj.tmathcoding.vn/api/v3/*` | all API traffic | the judge itself: auth, contests, problems, submissions, leaderboard, client-release manifest |
| `oj.tmathcoding.vn/api/v3/contests/<contest_key>/code-share/me` (GET/PUT/DELETE) and `/code-shares` (list, `{student_id}`, `{student_id}/status`) (pass #181) | only in a contest, when you open Code share | authenticated reads of the contest's shared-code list and other students' source, and a revision-gated PUT/DELETE of **your own** share (`expected_revision`, participation id, problem code, language, source). The client never writes another student's share. |
| `oj.tmathcoding.vn/api/v3/auth/verify-password`, `/organizations`, `/organizations/{id}`, `/years`, `/achievements`, `/achievements/featured` (pass #181) | only on the Community page's account check / browsing tabs | the documented settings password-check gate and read-only browsing lists. `/years` and `/achievements*` are unauthenticated public reads; every other row carries the session token. No new third party is contacted. |
| `oj.tmathcoding.vn/api/v3/homework` and `oj.tmathcoding.vn/api/v3/contests/<contest_key>/homework*` (pass #181, Official 1.1.1) | only while the Homework view is open — the global list, a contest's homework context, a problem detail/submit, or the submission history/detail/source | authenticated reads of assigned work, its deadline/state/progress and your own homework submissions. The POST sends only `{language_key, source}` under the same disclosed submit headers. No homework SSE path exists in the contract: non-terminal submissions are checked by bounded REST polling (10 s), never by an invented endpoint. Homework navigation is blocked while a contest is active, matching Official. |
| `oj.tmathcoding.vn/api/v3/bootstrap`, `/problem-classes`, `/problem-class-requests` (GET/POST), `/problem-class-requests/{id}/votes` (POST), `/problem-class-revocations` (POST) (pass #185) | only on the Community page's site/classes tabs, on demand | the documented boot payload observed (never adopted as delcc's navigation) and the problem-class system's inputs verbatim (`{problem_class_id, reason}`, `{decision, comment}`, `{grant_id, reason}`). The GET shapes are undocumented in the spec — the views render whatever the server sends, defensively, nothing invented. No new third party is contacted. |
| `oj.tmathcoding.vn/api/v3/submissions/stream` and `oj.tmathcoding.vn/api/v3/participations/<id>/submissions/stream` (SSE) | while the Submissions view is open — the public feed, or a contest you participate in | a long-lived authenticated Server-Sent Events connection used as a **bell**: any non-ready event triggers a refresh through the documented REST list call, and the stream payload itself is never trusted as data (pass #164). Opened by the Rust shell commands `submission_stream_start` / `submission_stream_stop` (EventSource cannot carry a Bearer header and `api_fetch` buffers whole bodies); a browser-dev fallback reads the same wire via `fetch` + ReadableStream (`src/lib/substream.ts`). Carries `Authorization: Bearer <token>`. The path is pinned to exactly these two shapes with a non-empty digit-only id and a 256-byte cap. Bounded: at most **4 concurrent streams** (a slot is reserved atomically under the registry lock before the connect), 64 KiB lines / 256 KiB frames / 64 data lines per frame in the browser (native has separate caps), a 30 s response-header ceiling and 90 s idle watchdog. Registry entries bind to the invoking window label; page-load Started/window Destroyed cancel that owner's streams, including header-wait and heartbeat-only pumps. Failed channel sends also clean up. This is not a general Channel-drop detector; real WebView reload observation remains an integration check. |
| `oj.tmathcoding.vn/api/v3/client-releases/downloads` POST | only when you click the update banner's "open official installer" button | the official feed's own download counter — the same call the official client makes; query carries channel, platform and release ID. No Bearer token is passed, but the desktop API wrapper adds disclosed runtime/device/client headers; this is not anonymous transport. |
| `oj.tmathcoding.vn/<user profile pages>` | only when viewing another user's profile | reads the site's **public** profile page — the bytes an anonymous browser receives — to pick up the gravatar hash the site itself publishes there. Validated (the site's empty-string hash placeholder is rejected), cached locally (FIFO-capped); one successful GET while that user remains cached; misses or later eviction permit another read. Fetched by the Rust shell (`site_fetch`) — these pages carry no CORS header for the webview. See `src/tmath/avatars.ts` for the honesty notes. |
| `api.github.com/repos/afalseskybroken/delcc/releases?per_page=1` | once per boot (pass #134, the footnote update dot) | a READ-ONLY check whether a newer delcc release exists — the dot in the sidebar footnote (green [Up to date] / red [Update available], click opens the releases page). The judge's client-releases feed cannot answer this (delcc adopts whatever client version that feed demands, by the shim above, so it is always "in sync" by construction). Carries no tokens or cookies; `Accept: application/vnd.github+json` + the delcc user agent; 10 s timeout; an 8 MiB response cap; the URL is pinned to exactly one host:path inside the `update_check` command — webview content cannot aim it elsewhere; a failure leaves a neutral grey dot (no evidence, no claim) |
| `www.gravatar.com/avatar/<sha256>` | whenever a gravatar hash is in play: your own (the server delivers it on self-view) AND other users' — hashes harvested from their public profile pages via the `site_fetch` row above, and from public list responses | avatar images, requested with `referrerpolicy="no-referrer"`, `d=404` so nothing else is fetched |
| `www.youtube-nocookie.com/embed/<id>` (+ `www.youtube.com/embed/<id>`) | only when a profile's About markdown embeds a YouTube video (the official client renders the same embeds) | an iframe the sanitizer keeps ONLY for these two origins (scheme+host+path shape-checked); the shipped CSP `frame-src` pins the same two hosts — the page cannot frame anything else |
| `oj.tmathcoding.vn/api/v3/contests/<contest_key>/submission-history` and `/{submission_id}` and `/{submission_id}/source` (GET) (pass #197, Official 1.1.2) | only when you switch the contest-scope Submissions view to the history feed, and the contest payload carries `can_view_submission_history` | authenticated, paged reads (`page`, `page_size` 1..100, bounded before sending) of the contest's submission history for every participant, one submission's judge detail, and its source when the server allows it. The server's own `can_view_detail` / `can_view_source` flags gate the UI; the client never requests a row the server marks hidden. No new third party is contacted. |
| `oj.tmathcoding.vn/api/v3/contests/<contest_key>/workspace?participation_id=&problem_code=` (GET) | Contest View | Opening a specific problem sends both parameters together when the current contest's participation ID is known. Background refreshes and reads with either value missing omit both parameters. |
| `oj.tmathcoding.vn/api/v3/contests/<contest_key>/leaderboard?include_metadata=true` (GET) (pass #197) | only for an ended contest's frozen final board | asks the judge for the `LeaderboardViewSchema` variant (name, problems, rows, canPoll) instead of the bare row array, so the final board's problem headers come from the server. Only a 400/422 metadata rejection retries the documented bare form once; other errors propagate. Empty problem metadata remains a display limitation. |
| `oj.tmathcoding.vn/api/v3/contests/<contest_key>/problems/<problem_code>/submit?participation_id=<id>` (GET) (pass #198) | after an ambiguous regular contest submission POST, or after you explicitly choose a saved pending submission's receipt lookup | reads the documented `SubmitResponseSchema` receipt using the intent’s `Idempotency-Key` and the current runtime’s `X-Device-Id`. Restart creates a new device ID; cross-restart server device-binding compatibility is not established here. A confirmed receipt acknowledges and removes the bounded local pending record; an absent, denied or unreadable receipt leaves it available for an explicit user action. The source, contest identity and key are retained only in the owner-scoped encrypted desktop store (plain localStorage in browser development) until acknowledgement. |
| `api.github.com`, `github.com/afalseskybroken/delcc/releases/download/*`, `objects.githubusercontent.com`, `release-assets.githubusercontent.com` | after opt-in, on startup, manual Check now or a visible six-hour check | repository-only Windows x64 update metadata/executable/signature; exact initial URLs and HTTPS redirect hosts checked, 1 MiB/64 MiB/16 KiB caps and 120-second overall preparation deadline. No judge credentials; automatic proxy use disabled. |
| Public HTTPS image hosts supplied by statements/profiles | pane rendering, or explicit loading in manual-media mode | `asset_fetch` supplies bounded images as `data:` URLs without cookies or judge tokens. The host sees the viewer’s IP; DNS/redirect limits are described below. |
| System-browser HTTPS destinations | explicit OAuth, installer, project/YouTube or profile-link actions | `open_url` allows the judge, official download host, Google accounts and project/YouTube hosts listed in native code. Arbitrary profile HTTPS links use `open_profile_url` with native destination confirmation. The external browser’s cookies/navigation are outside delcc’s HTTP clients. |

Authenticated API calls carry `Authorization: Bearer <token>`. In Tauri the
API wrapper attaches client/device headers broadly; browser development attaches
them for submit, problem-detail and explicitly requested header paths.
`X-Device-Id` is a fresh random UUID v4 per runtime, derived from neither hardware
nor account and never persisted; the legacy stored device key is removed on load.
`X-Client-Version` prefers the official feed's `required_version`, accepts supported
fallback fields and retains its previous/built-in value if synchronization fails.
It is not delcc's release version. The 426 compatibility shim remains the
maintainer-approved policy; historical probes and the 2026-10-29 terms observation
are not current server guarantees or legal assurances.

`X-Client-Platform` maps navigator Windows to `windows-x64`, Mac to `macos-x64`,
and Linux to x64/arm64 using user-agent hints; unknown platforms omit it. This
coarse mapping can mislabel unsupported architectures and is not CPU attestation.
The shipped target is Windows x64. `X-Request-Id` is fresh per request rather than
the previously observed Official per-launch ID. The server can observe that
lifetime difference; authenticated calls remain linkable through credentials.
`Idempotency-Key` is minted once per logical submit and reused in the existing
version/token-negotiation replays. The documented server contract describes result
replay and `IDEMPOTENCY_CONFLICT`; that is distinct from a fresh application retry.
For regular contest submissions, the bounded recovery record also
retains that key with the exact source, contest, problem, language and participation ID in the
owner-scoped secure store until a user-triggered receipt lookup or retry confirms the result;
it is removed after acknowledgement and is never sent automatically.
Public/homework paths have no documented receipt lookup. Their separate local
uncertainty marker records that an attempt may have reached the judge, survives
solve-pane remount/restart, and requires explicit history review before another
attempt. Acknowledgement is local; it cannot establish or cancel a server result.
No marker causes an automatic POST or saved-source replay. Existing transport
replays for token/version negotiation remain distinct from retrying an ambiguous
submission. See [durable uncertainty](ASSESSMENT-2027-01-01-UNCERTAINTY.md).
`X-API-Scope` is deliberately absent. Historical probes did not require it on
the inspected read surfaces; write-side per-endpoint mapping and current server
policy were not re-established by this documentation review.

That is all. Concretely absent:

- no analytics, metrics, or usage reporting — with the single exception in the table
  above: the release feed's own download counter, fired only by your click on the
  banner's installer button (added to this table in pass #123; before that the call
  existed in code without a row here, which was exactly the disagreement this file's
  opening rule exists to catch)
- no crash reporting or error upload
- no automatic update downloads until the optional Settings control is enabled;
  the existing release notice check only reads metadata. Signed portable updates
  download after opt-in and install on normal exit; see AUTOMATIC-UPDATES.md.
- the shipped app bundles its required scripts/fonts and production CSP refuses
  external script/font CDNs. The Excalidraw development exception is below.
  Statement and profile remote images use the isolated native `asset_fetch`,
  accept only public HTTPS without URL credentials and `image/*`, and stream
  up to 2 MiB. A single 10-second deadline covers DNS, connection, up to three
  redirects and body reading. Each target is resolved once; every address must
  be public and the client pins that verified set. Cached host/port clients
  preserve the pins. Each redirect repeats the same validation; automatic
  redirects and automatic proxy use are disabled. Networks requiring a proxy
  may fail to load these images. No cookies or judge tokens are attached. Images
  enter the page as `data:` URLs; the remote host still sees the viewer’s IP.
  Failures/refusals and images beyond eight per pane retain visible fallback
  links. Avatars and permitted video frames have the separate rows above.
- CPH orchestration (`src-tauri/src/cph.rs`) makes no judge/coordinator network
  calls. It compiles and runs your code locally; compiled/debugged/job code may
  use the host network, and the restricted Run token is not a firewall. pass #144 (W8-L18) states a
  platform boundary plainly: native source-execution and toolchain confirmations
  are Windows mechanisms. Other production platforms refuse when approval is
  unavailable. Each debugger session requires approval; Run/Compile approvals
  last only for this app process, and compilation alone never authorizes Run.
  Automated execution fixtures authorize their own state explicitly and do not
  establish a production dialog. Windows remains the
  shipped target, with DPAPI, Job Objects and native dialogs.
- **Pass #159/#160 — the run-path sandbox (amended pass #163, wave-12 W12-01/02/08)**:
  the RUN of untrusted contest code executes under a RESTRICTED token via delcc's
  own launcher — the intermediate lowers its OWN token (privileges are removed except
  an already-enabled `SeChangeNotifyPrivilege` for path traversal; the
  Administrators and NETWORK groups are marked deny-only best-effort; the
  integrity level LOW) and the session temp directory is labeled LOW (the sandboxed
  child's intended writable working corner). It is FAIL-CLOSED: a self-restriction failure
  refuses the run (the launcher exits 3 with the reason on stderr) — there is NO
  plain-spawn fallback. The traversal exception preserves the caller's existing
  capability only; it never enables a missing or disabled privilege. It permits
  reaching an already-accessible file through its parent path, without granting
  file read/write rights or bypassing LOW integrity. Removing traversal broke Windows final-path queries
  and caused CPython's startup warning "Failed to find real location". The native duplicated-token regression checks the complete remaining privilege list,
  that removed privileges cannot be re-enabled, exact traversal state, executable
  path resolution, LOW integrity, permitted LOW writes, and rejected MEDIUM writes.
  The duplicated-token regression passed in the local Windows test run.
  Release-mode Python/C++ controls also passed ordinary launches, traversal-denied
  parent paths and working directories, expected LOW integrity, and preserved
  stderr. Explicit target-file execution denials remained refused. Other ACL or
  policy causes of error 5 are not covered by this repair. The filter removes
  held non-traversal privileges before it starts
  the child, including when delcc is launched elevated. The Administrators-group
  deny-only adjustment remains best-effort, and no genuinely elevated interactive
  runtime test has established that group's state. This does not make Run a
  boundary against a compromised page.
  The COMPILE step (trusted, allowlisted toolchains) and the
  debug lane are NOT launcher-wrapped; they retain the caller’s rights (including elevated rights if delcc was elevated),
  the historical posture. Pass #166 (wave-10 S1) states the consequence plainly: the
  debug lane (`debug_start`) is an **unsandboxed execution path at the user's full
  rights**. Each session now requires native source-execution approval before
  compilation. Production non-Windows builds refuse where that approval is unavailable. The
  restricted-token sandbox is therefore **Run-only defense-in-depth, NOT a
  page-compromise boundary**: a compromised page does not need to defeat it, because
  it can request a native approval prompt for the debug lane. Other locations whose
  ACL/integrity permits LOW writes may also be writable; the session corner is
  not proof of whole-filesystem write isolation. The page boundary (CSP, the
  sanitizers, the boot gate) remains the real wall. Pass #163 restored this
  boundary: #159–#161 had
  inadvertently wrapped the compile step too, which broke C++/Rust compilation — a
  LOW-integrity compiler cannot write its intermediate temp files to the user's
  MEDIUM-integrity `%TEMP%` (Windows MIC no-write-up). Residuals, disclosed: the
  NETWORK group deny is best-effort (an interactive logon token usually does not
  carry S-1-5-2) and covers authenticated connections only — LOW integrity does NOT
  block outbound calls at the user's rights; the run response carries a `sandboxed`
  flag (true when every case ran wrapped with its temp corner labeled) for
  diagnostics; the solve view displays its sandbox status as informational text.
  **THE LABELING CORRECTION (pass #186, the wave-16 adjudication):** Sonnet's
  wave-16 re-read found that `label_dir_low` had passed the security DESCRIPTOR
  pointer where a SACL pointer belongs — the label call very likely failed on
  every run since #159, and #159–#181's "labeled corner" claim was FALSE in
  practice (the auditor's own wave-10 miss, self-reported). #182 fixed the API
  misuse; #186 found the corrected route still failing (ERROR_NO_TOKEN 1008 —
  the post-creation SACL write needs SeSecurityPrivilege a normal process does
  not hold) and replaced it with the documented no-privilege path: the session
  dir is CREATED with its LOW label (`create_dir_low`, the label in the
  creation security attributes), the label-presence test (`icacls` read-back)
  pins it in CI, and the labeling failure now names its OS error in the run's
  spawn_err. Current regressions exercise actual LOW writes and MEDIUM-write refusal in
  the test environment. Label presence alone does not establish every host’s
  kernel policy or the behavior of a separately installed binary.

JSON API requests use src/lib/transport.ts (Rust proxy first, browser fetch
without a bridge). Streams in src/lib/substream.ts use native commands and a
bounded browser fallback; src/lib/verdict.ts shares transport. Public profiles
use src/tmath/avatars.ts and site_fetch; delcc release checks use updateCheck() in src/lib/transport.ts and the
update_check native command; src/lib/updater.ts checks the judge release via API. The table also includes remote images/embeds. Read these modules
and the Rust commands; a fixed “four files” claim is not a complete network audit.


Path guards: native `api_fetch` requires a leading `/`, rejects literal `..`
in the path component and rejects a canonical URL outside `/api/v3`.
`site_fetch` independently requires a normalized nonempty `/user/` path, without
query, fragment or backslash, and the pinned public-site origin. The shared HTTP
client follows bounded redirects only to the judge over HTTPS. API paths are
not re-scoped on each same-origin redirect. Double decoding by a server remains
a conditional normalization concern; no deployed-server escape was demonstrated
or ruled out by this local documentation review.

The default TMATH **Problems page normally uses server pagination**. Search, topic,
group and progress filters are sent to the API; row progress comes from the server's
`user_progress` field. Progress filters remain usable without a client catalogue.
Selecting a global column sort (code, name, topic, points or solver count), including
a saved sort on a later visit, can instead start a read-heavy catalogue scan. It
reads up to 300 problem-list pages and, after a complete list, your public profile's
`solved_problems` and up to 50 pages of your own submissions, at 100 rows per page.
Short pages/end-of-list responses stop the walk; unrecovered errors stop further
scheduling and leave the index incomplete. These page caps bound scheduling, not
the number of HTTP attempts: 429/5xx responses have bounded retries with backoff.
Scans share adaptive concurrency that decreases after 429 responses; this does
not guarantee that the server will never rate-limit the client.

The index is kept only in memory, associated with the signed-in account and
invalidated after 60 seconds when the Problems page next renders, on explicit
refresh and relevant submission/navigation/session changes. An interrupted
incomplete scan is discarded. Global sorting uses a complete compatible index;
while it is unavailable, the page still uses server results and shows an indexing
or unavailable notice. No catalogue is written to persistent storage; the sort
preference itself is saved. See `src/tmath/app.ts` for the precise invalidation,
fallback and scan-attempt rules.

## Authentication and recovery data at rest — 0.3.64-alpha source

- Windows builds with `secure-store` keep refresh tokens in the **DPAPI-protected secure store** (pass #78): the Rust
  shell encrypts them with `CryptProtectData` and writes the blob to
  `%APPDATA%\vn.delcc.app\secure\*.bin`. The webview's `localStorage` no longer
  holds newly stored tokens. Legacy plaintext copies (delcc-auth, delcc-profiles)
  are removed only after bounded secure migration publishes successfully. Profile
  initialization migrates before modern projection for every layout. Publication
  failure retains the legacy plaintext for recovery and records a diagnostic;
  treat that retained copy as sensitive. Failure is not merely a one-time re-login.
- **DPAPI is not a sandbox.** It is user-scope and machine-bound: malware already
  running as *your* Windows user can decrypt these blobs, exactly like it could
  steal the official client's Credential Manager entry. What the move buys: the
  threat shifts from "read a plaintext file" to "run code as the user" — the same
  boundary every local client (ours and the official one) sits behind. While in
  use, tokens still cross the webview IPC and ride memory as Bearer headers —
  inherent to a webview client, stated here rather than hidden.
- Native builds without Windows+`secure-store` cannot encrypt these credentials;
  protect/unprotect reject rather than provide a portable credential backend.
  Plain-browser development retains plaintext localStorage as its documented
  development lane, not the shipped Windows posture.
- Optional quick-login may store a password per profile: the vault lane
  (`src/lib/vault.ts`, AES-GCM behind a PBKDF2 lock hash) is unchanged by #78;
  wiring it into the tmath layout stays queued.
- For comparison: the official client persists its refresh token in Windows
  Credential Manager (DPAPI, user scope) and has been observed carrying
  credentials across its IPC surface in plaintext. delcc now matches the at-rest
  posture and discloses the IPC path.

Mitigations available today: profiles can be tokenless (`needsReauth`), the
lock feature gates profile use behind a hash, and explicit session/profile removal
clears its owned local credentials. Signing out does not promise to erase every
saved profile or revoke every server session.

## Other data at rest

- drafts/filters/preferences: `localStorage` keys, all prefixed `delcc-`
  (drafts, preferences, sidebar, sort orders, subs filters, the active-profile
  pointer)
- Local testcase pools use plain `localStorage` keys `cph-tc:<problemCode>` and
  are shared by problem code across layouts, not isolated by account. They are
  not uploaded by the local runner. Empty expected output and an unscored case
  have different meanings; older empty entries need deliberate user review. See
  [testcase expectation and upgrade guidance](TESTCASE-EXPECTATIONS.md).
- pending contest recovery: `submission-intents.bin` in the DPAPI store on desktop; the
  exact source, UUID idempotency key, contest/problem/language and participation ID are
  bounded to four records and seven days and filtered by the current username. Valid
  records outside the existing age/future-clock tolerance are excluded and may be
  removed on load; otherwise removal follows receipt acknowledgement or deliberate
  discard. Expiry and discard cannot cancel a submission on the judge. Corrupt JSON,
  oversized data, unsupported versions, excessive record counts, duplicate UUIDs or invalid rows reject
  reads and subsequent mutations without overwriting the stored bytes. A saved UUID
  belonging to another owner or carrying a different retry payload cannot be replaced.
  Re-saving an identical intent retains its original bytes. Plain-browser development
  uses `delcc-submission-intents-v1` in localStorage. This is recovery data, not a token;
  both Tauri context markers force native classification even if the initial bridge
  probe fails. A missing initial or later native bridge rejects operations rather than
  selecting browser storage. It remains sensitive source code and is never logged.
  No retry is automatic. See the
  [historical intent-work review](ASSESSMENT-2027-01-01-INTENTS.md). An unreadable
  store has no automatic reset or dedicated recovery UI: preserve its raw file or
  browser-development storage value before deliberate repair or support investigation.
- Public/homework uncertainty: an owner-partitioned native store named
  `submission-warning-<digest>`, where the digest is unpadded base64url SHA-256
  of UTF-8 `delcc-submission-uncertainty-v1:<normalizedOwner>`. The native name is
  62 ASCII characters and omits raw usernames; it does not establish anonymity.
  Plain-browser localStorage uses
  `delcc-submission-uncertainty-v1:<encodeURIComponent(normalizedOwner)>`. The
  `submission_warning_get`/`submission_warning_put` commands keep the Windows
  `secure-store` build on its existing DPAPI `secure/<name>.bin` file. Other native
  builds deliberately use `<app_data>/submission-warnings/<name>.json`, bounded
  plaintext metadata with owner-only Unix permissions or a protected owner/SYSTEM
  Windows ACL. Native validation rejects unknown fields and mismatched owner-name
  digests; atomic publication uses a fresh temporary file. The portable backend
  preserves corrupt existing bytes and rejects failed reads/writes. It does not
  provide credential encryption or extend the DPAPI-only credential/exact-source
  contest stores to other platforms. No caught native error selects a different
  backend. Both Tauri context markers are honored:
  an initial null bridge probe or a later unavailable native store blocks dispatch
  rather than falling back to browser storage. Each record contains only
  an attempt UUID, normalized username, `public` or `homework:<key>` context,
  problem code and creation time. It contains no source, language, credentials or
  saved receipt. Each account's store permits at most 32 records and 64 KiB, with
  one marker per context/problem and no automatic age expiry. A positive
  documented response or definite rejection can clear its matching attempt;
  ambiguous outcomes retain it. Explicit history acknowledgement or an explicitly
  acknowledged new attempt resolves/replaces only that marker. Storage failures
  block new dispatch; corrupt, unsupported, duplicate, foreign-owner or oversized
  data is preserved. An owner-wide Submissions manager permits explicit history
  acknowledgement even if an old problem/history API request fails; it does not
  verify the user's history review. Metadata is private usage history, not
  telemetry. Local in-flight
  claims and serialized operations coordinate panes in the current runtime; they
  are not a cross-process transaction or a server exactly-once guarantee.
- tokens + saved profiles: DPAPI-protected blobs at
  `%APPDATA%\vn.delcc.app\secure\*.bin` (see above)
- For file-based problems, Run creates a fresh working directory per test
  case, separate from cached builds. Only the problem's declared basenames
  are accepted. Case text seeds the input; the empty output is held open
  and read through the original handle for scoring (1 MiB limit). Write
  in place: replacing the file is blocked on Windows and rejected on Unix.
  The limit bounds captured data, not disk use between checks. An
  unspecified side uses stdin or stdout. On Windows, only this disposable
  directory propagates its LOW label to the fixtures. Cleanup runs on
  return, including errors and Stop; a crash or locked files may leave
  temporary data behind. Debug sessions do not simulate problem files.
- CPH build dirs: per-run temp dirs (`delcc-cph-*`) and a cached build directory.
  Cleanup is attempted on normal ownership/exit paths; crashes or OS cleanup
  failures can leave files, and executing code may write elsewhere.
- window identity (pass #106): the custom title and icon data URL live in
  `delcc-window-title` / `delcc-window-icon` in localStorage; the icon never
  leaves the device (canvas → RGBA → the window manager, no network)

## Local process surface — current source

Local source compilation/execution uses the pass-#78 binary allowlist
(`validate_binary`): detector candidates ∪ live-detected toolchains ∪
Settings-registered overrides, per language. Pass #106 adds one new face on
that same posture — the **step-by-step debugger** (`debug_start`/`debug_step`/
`debug_stop`, Shift+Run — pass #124 adds Ctrl+Run with the Run label mutating
while Ctrl is held):

- the compiled family (C/C++, Rust, Go, Pascal) compiles your draft with the
  SAME allowlisted compiler, only with debug info (`-g -O0`, `-g`,
  `-gcflags=all=-N -l`, `-g` respectively), into a per-session temp dir that
  dies with the session;
- the debugger binary (gdb) is chosen Rust-side — the compiler's sibling
  directory, then PATH — and gated at gdb ≥ 8 (7.6.1 probed broken on file
  redirection); the webview cannot nominate a debugger path; since #123 the
  session spawns gdb with `-nx` (no init-file injection path);
- gdb executes only the binary delcc just compiled — but that debuggee runs at the
  user's FULL rights (unsandboxed), UNLIKE the sandboxed Run, so its blast radius is
  LARGER than a sandboxed run, not equal to it (pass #166, wave-10 S1: the old "same
  blast radius as a normal run" wording predated the #159 Run sandbox and is no longer
  true); the whole gdb+inferior tree runs under a KILL_ON_JOB_CLOSE Job
  Object and `taskkill /T /F` on stop;
- **Python (pass #124; control stream updated 2026-12-08)** runs on its own
  lane: delcc generates a wrapper script in the session temp dir that runs
  the draft under `pdb`. The debuggee's stdin is the case file (`input()`
  reads the case, never the command pipe), and its stdout writes through to
  the session output file. PDB stop/locals frames use the child-stdout control
  pipe (`sys.__stdout__`); ordinary debuggee stderr is drained separately into
  a bounded diagnostic tail. Per-session nonces distinguish stale/accidental
  frames; code in the same Python process can inspect wrapper state and handles,
  so these markers do not establish a sandbox. The nonce is present in the
  generated wrapper and is not a secret from the debuggee. Deliberate code can
  recover it, write directly to the control descriptor, forge stop/locals frames
  or disrupt a query. This can falsify or interrupt its own debugging session;
  moving the wrapper file does not isolate code running in the same process.
  Frame forgery adds no privilege beyond the debuggee's existing full user rights.
  Each stop, locals-success or locals-error frame starts with a newline that
  terminates already-written partial control output, including output from
  `repr` evaluation. The separator, frame and trailing newline use one Python
  write followed by a flush. This keeps preexisting junk from swallowing the
  next marker; concurrent hostile writers can still interfere. A single text
  write does not guarantee OS-level atomicity for an arbitrary-size reply.
  The fixed command set is n/s/r/c
  plus one locals query per stop, with no raw passthrough. Only the allowlisted
  Python binary is executed;
- **Python locals use bounded whole-reply refusal (PF07).** The producer selects
  at most 200 locals and slices each value's `repr` to 2,000 characters before
  JSON encoding. These are character/row bounds: JSON escaping and unbounded
  variable/type names can exceed the wire budget. The reader retains at most
  256 KiB per physical protocol line and drains the rest. Generated frames start
  on their own line, separated from a preceding prompt or partial junk. An
  incomplete, malformed or oversized locals frame fails the entire
  query with an error; it never becomes a successful partial snapshot. A valid
  complete reply is separately limited to 200 rows and a 64 KiB display budget,
  with `locals_truncated` set when rows are omitted. The producer regression
  (`tools/audit-pdb-repros-2026-12-02.py`) executes the current wrapper/command
  with owned fixtures and reports exact wire boundaries. Its success alone
  does not establish Rust consumer or full application completion;
- **Java and JavaScript are NOT wired yet** (pass #124): the honest error names
  the queue (jdb lane / inspector CDP lane). Nothing pretends.
- a debug session holds the single Job slot, so no second compile/run can
  start under it; session stdin/stdout are files in the session temp dir;
- process-tree kills prefer the system `taskkill.exe` by absolute path (pass
  #154): Rust's Windows executable lookup starts in the app's own directory, so
  a planted `taskkill.exe` beside `delcc.exe` could otherwise win. System32 is
  resolved from `SystemRoot` (or `C:/Windows` if unset). If that executable is
  absent, a bare-name fallback remains; this is not unconditional binary pinning.
- the version-tap and window-identity features open only the GitHub Releases
  page through `open_url` (github.com was already on the allowlist).

### Toolchain & debugger consent — disclosed residuals (pass #163, wave-12)

The confirm-once consent model (planted toolchains, PATH debuggers, Settings
overrides) is a **trust-on-first-use, path-string** model. Its limits, stated plainly:

- **Consent rides the path, not the file (W12-15).** Acceptances and refusals are
  recorded by path string in the shared `confirmed_fixed` / `refused_fixed` sets, used
  for BOTH the compiler and the debugger (`consent_debugger`). No file identity (hash,
  size+mtime, or signer) is pinned. Two consequences: a confirmed file can be **swapped**
  (same path, new bytes) and run without re-asking; and a path confirmed as a *compiler*
  is auto-accepted as a *debugger*. The boundary this sits behind: a local attacker who
  can rewrite a confirmed toolchain already has write access to your toolchain directory
  — the same boundary every local client (ours and the official one) sits behind.
  Content pinning is queued.
- **Symlink following in the user-trusted class (W12-13).** The C5 reparse-point refusal
  (`symlink_metadata`, never follow a symlink) covers the attacker-plantable discovery
  roots: the fixed-root glob, the VS Code extension scan, `walk_find`, the Java sibling
  *detection*, and fpc. It deliberately does NOT cover `resolve_in_path` (PATH
  resolution), the Settings-override `is_file` check, the run-lane Java sibling, or
  `find_gdb` — those follow symlinks because legitimate PATH entries (`python3` →
  `python3.12`) and user-registered overrides ARE symlinks; refusing them would break
  detection and the #163 execution pinning. A symlink planted in a PATH directory or
  registered as an override can therefore redirect to another executable; both are
  user-controlled inputs, not attacker-plantable fixed roots.
- **Dialog coalescing and cooldown (W12-14).** Detection serializes on one async gate
  (`detect_gate`) held across the planted-candidate dialog — deliberate coalescing so
  concurrent detections never double-ask or spawn-storm; a slow answer blocks other
  detections until it lands. The page-driven Settings-override dialog (`cph_set_override`)
  is rate-bounded by an in-memory cooldown (2 s global, 5 s per-path, at most 128 tracked
  paths, oldest evicted) so the page cannot open one modal per call. The cooldown is
  forgotten on restart; the consent is not. Override refusal is intentionally NOT sticky
  — re-registering the override is the user's change-of-mind escape (a planted-candidate
  refusal IS sticky).
- **Debugger event queue (W12-19).** The per-session gdb event queue is bounded at 512
  records, drop-oldest — a COUNT cap (each record ≤ the 256 KiB line cap, so ~128 MiB
  worst case under a malfunctioning approved debugger). Pass #163 fixed the desync:
  `wait_stopped` now drains to the next `*stopped`, skipping the `=thread-*` /
  `=library-loaded` / `*running` notifications `transact` queues, instead of handing
  `snapshot` the first record of any kind. Residual: a >512-event flood inside one
  transaction could still evict the `*stopped` before it is consumed; the wait then times
  out honestly (a failed step, not a desync). A byte-budget queue is queued. The threat
  model throughout is an already-approved debugger — trusted to run your code.

CSP note discovered by the boot-gate pass (#106): DOMPurify's DOMParser
fallback parses hostile HTML via `innerHTML` on an inert implementation
document, which Chromium reports as `script-src-attr` violations — the CSP
BLOCKS those never-executed attributes (parse-only; sanitization completes
and the execute-vectors stay dead). The statement browser test tolerates
exactly that fingerprint and fails on anything else.

Third-party graph stack (#109, reworked by #111): the tools panel’s graph tab runs
[Another Graph Editor](https://github.com/anAcc22/another_graph_editor) (MIT) — the same
app the official client’s graph tool loads — vendored as REACT SOURCE under
`src/vendor/age/` (the original #109 shape was an offline iframe over a built artifact
under `public/age/`; #111 retired the iframe and the standalone app shell and the tools
panel now lazily imports the vendored source, mounted client-side — no cross-origin
frame). Its only runtime fetches are the canvas fonts served same-origin from
`public/age/`; nothing else leaves the machine. The remaining `frame-src 'self' …`
grants in the CSP serve the statement pane’s YouTube embeds, not the graph stack.
Licenses and the vendoring recipe are recorded in
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

Sketch tab (#112): Excalidraw 0.18.1 (MIT) renders as a lazy React component in the
tools panel, and the scene persists locally in the delcc-sketch-scene localStorage key.
Fonts, precisely (reconciled in pass #164, wave-11 W11-L18): the app points
`EXCALIDRAW_ASSET_PATH` at its own same-origin copy — the five core families the
canvas uses (Excalifont, Nunito, Liberation, Cascadia, ComicShanns; 0.3 MB under
`public/excalidraw/fonts/`), served from `self` under the CSP's `font-src 'self' data:`.
Excalidraw's loader keeps a hard-coded esm.sh CDN fallback AFTER the configured paths;
the shipped CSP refuses that origin, so a skipped family's subsets (Xiaolai CJK,
Virgil, Lilita — 13+ MB, deliberately not shipped) fall to SYSTEM fonts, honestly.
Disclosed dev-only leak: plain-browser development has no CSP, so those skipped
families may fetch from esm.sh during sketch use in `vite dev` — never in the shipped
app. The claim "no CDN in the shipped app" holds; "no CDN anywhere" did not, and this
paragraph is the correction. Bundle slimming (pass #171, He's order): the dist no
longer ships two dead-weight classes — the KaTeX woff/ttf fallback fonts (WebView2
is Chromium and always selects woff2; the built CSS's @font-face src lists are
rewritten to woff2-only at build time) and the 48 Excalidraw locale chunks beyond
delcc's own language surface (en/vi-VN/zh-CN — Excalidraw's loader try/catches the
dynamic import and falls back to the English strings, so picking a dropped language
inside the sketch's own picker renders English, it cannot crash). Both removals run
in the build (`vite.config.ts`, the delcc-slim-dist plugin) — no post-build file
surgery, nothing upstream patched. The five standalone font notices under
`public/excalidraw/fonts/LICENSE-*.txt` were added locally in pass #170 from
the separate sources identified in their headers. They are not standalone
files supplied by the locked npm 0.18.1 archive; some archive source maps do
contain OFL-related information. The Liberation binary's historical metadata
and adjacent notice differ; its earlier author/transform/license chain remains
open despite the exact npm/Excalidraw byte match. The AGE JetBrainsMono fonts
now have a complete adjacent OFL text from a pinned JetBrains author commit,
with exact hashes recorded; their earlier transformation chain remains open.
Notice delivery and immediate copy identity do not establish every exact
font binary's complete provenance.
See [third-party notices](THIRD-PARTY-NOTICES.md) for the per-family attribution
and open provenance questions.

## Dependency advisories — dated results

These retained results are historical receipts, not current clearance of every
feature, target or binary. Run the current gates in [BUILDING.md](BUILDING.md)
for a new assessment.

On 2026-12-02, fresh production-only and full-dependency npm audits of the repaired lockfile reported
0 vulnerabilities at every severity. The pre-repair result was **one critical**
(`cross-spawn` 7.0.6, GHSA-ghv9-86vm-4v8m) plus four propagated low entries for the
Mermaid/KaTeX chain. `cross-spawn` now resolves to **7.1.2**; the KaTeX override
resolves both root and Mermaid imports to **0.19.1**. Fresh private npm ci and the offline Chrome
Mermaid math/conversion regression passed. This is a dated dependency-graph
result, not proof of exploitability before the fix, universal compatibility,
future advisory clearance or proof about a separately released binary.

### RustSec result — 2026-12-02

cargo-audit 0.22.2, against advisory database checkout
`8b46c1ad6c00f8bf237b4b12a64652364eb3b2e8` (1,594 advisories), initially matched
`cookie` 0.18.2 (RUSTSEC-2026-0594) and `url` 2.5.8 (RUSTSEC-2026-0592).
The lockfile now resolves `cookie` 0.18.3, `url` 2.5.9 and the required
`form_urlencoded` 1.2.3. The repeated scan reported **no vulnerability matches**
for lockfile SHA-256
`7042774f69d98e672bc7a9bd026b17d0832c2a13f6fb642fb1fad703b7a57770`.
This is a dated lockfile/database comparison, not a reproduced exploit or a
clearance of every feature/target. The run explicitly used **--no-yanked**;
yanked-package checking was excluded, not established clean.

Six notices remain:

| Kind / advisory | Package | Checked target attribution |
|---|---|---|
| unmaintained / RUSTSEC-2026-0543 | chrono 0.4.45 | absent from both checked normal/build trees; other-target attribution unresolved |
| unmaintained / RUSTSEC-2024-0370 | proc-macro-error 1.0.4 | Linux normal/build tree |
| unmaintained / RUSTSEC-2026-0371 | zbus_names 4.3.5 | Linux normal/build tree |
| unmaintained / RUSTSEC-2026-0370 | zvariant 5.15.1 | Linux normal/build tree |
| unmaintained / RUSTSEC-2026-0372 | zvariant_derive 5.15.1 | Linux normal/build tree |
| unsound / RUSTSEC-2024-0429 | glib 0.18.5 (advisory patched range >=0.20.0) | Linux normal/build tree |

None of these six appears in the inspected normal/build dependency tree for
`x86_64-pc-windows-msvc`; five appear for `x86_64-unknown-linux-gnu`.
Those are dependency-selection facts, not binary inspection or a Linux runtime
result. The notices remain maintenance/target qualifications; do not call this
“zero RustSec warnings” or infer that chrono belongs to either checked target.

### Historical record from 2026-11-01

This records a past sweep, not current advisory clearance. Production npm policy
blocks high/critical findings; unavailable/malformed reports fail the gate. Low/
moderate counts are not a verified baseline. RustSec needs a separate scan with
current advisory data; offline builds/tests do not substitute for it.

Pass #117 closes the first RustSec sweep the tree has ever had (cargo-audit 0.22.2,
1,395 advisories, run 2026-11-01): `rustls-webpki` 0.103.15 → 0.103.16
(RUSTSEC-2026-0382 — certificate verification could accept distrusted intermediates)
and `webpki-root-certs` 1.0.9 → 1.0.11 (RUSTSEC-2026-0383 — bundled roots trusted
distrusted emSign intermediates). Both sit on delcc's TLS verification path for every
HTTPS call the shell makes (`reqwest` → `rustls`), so the fix ships in the binary,
not just the lockfile — verified with `cargo tree`. The npm dev-chain advisory found
in the same sweep (vite `server.fs.deny` bypass, GHSA-8g5g-mxqh-grgj, moderate) is
dev-server-only and was bumped in the same pass (6.4.5). The sweep tooling is kept
for reuse so future passes can re-run it; production npm gates remain the CI audit.

## Reporting

Use repository Issues for non-sensitive reports. Ordinary issues are public;
an issue form is not a confidentiality mechanism. For sensitive matters, request
a private contact channel with minimal public detail. Never publish credentials,
private source or captures while requesting it. A network review must inspect
the API/media/update modules, native commands and browser handoffs as well as
searching for `fetch`; `src/lib/transport.ts` alone is not the entire surface.

## Non-negotiables (repeated from SUCCESSION.md because they belong here too)

1. The network surface above is closed. Any change adding a call updates this
   file in the same commit.
2. No undocumented behavior: nothing ships that a source reader cannot see.
3. Gaps are documented, never hidden.

See [automatic updates](AUTOMATIC-UPDATES.md) for the opt-in setting, signed portable assets and exit-time installation.

## 30 December 2026 assessment corrections

Profile images use a proxy-disabled client so checked DNS addresses determine
the connection. Networks requiring a system proxy may not load remote profile
images. Public-site avatar reads accept only normalized `/user/` paths. Profile
links show their destination and require a native confirmation before opening
arbitrary HTTPS hosts in the system browser; OAuth and installer links retain
their narrower host allowlist. Media loads automatically by default. Settings offers Ask before loading remote
media: statements and profile media show host-specific load buttons, Gravatar uses
initials, and profile sources are removed in an inert template before mounting.
The setting applies to newly rendered views. Requested third parties can observe IPs.

Each debugging session requires native source-execution approval before compile
or execution. The compiler and debugger still have full user permissions.
Production debugging refuses outside Windows when native approval is unavailable;
test builds use an explicit noninteractive implementation. Windows Run limits
file writes, not file reads or network access. Its inherited environment is
restricted to named runtime/path variables; compile and debug retain their
ordinary environment. These limits do not provide AppContainer containment.
New saved-password and lock records use 600,000 PBKDF2-SHA256 iterations; bounded
older records retain their stored iteration count for backward-compatible reads.
