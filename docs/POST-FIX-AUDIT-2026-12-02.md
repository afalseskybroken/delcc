# Post-fix audit — 2026-12-02

**Historical snapshot:** the nine open observations below describe 8229aee on December 2. [December 3 adjudication](PR1-REVIEW-ADJUDICATION-2026-12-03.md) implements scoped PF01/PF02/PF05/PF09 repairs and retains PF03/PF04/PF06/PF07/PF08. The JavaScript tool now checks those three fixed diagnostic cases as regressions; the Python PF03/PF07 tool remains a defect/policy diagnostic. Read the dated follow-up for validation status.

*Tiếng Việt: [POST-FIX-AUDIT-2026-12-02.vi.md](POST-FIX-AUDIT-2026-12-02.vi.md).*

This bounded review follows the unreleased source repairs based on
`ad564ead98f01d672d030f66b01ded327d744a75` (0.3.61-alpha). It records **nine
open runtime residuals: six P2 and three P3**. Five have diagnostic
reproductions; four have source or concurrency-mechanism evidence only.
Passing the earlier repair gates does not close these residuals or certify a
released binary. This publication changes documentation and reproducibility
material; it does **not** implement the runtime remedies below.

The public [95-obligation register](audit-remediation-register-2026-12-02.json)
retains original requirement bodies, implementation states and post-fix
follow-ups. The [evidence receipt](audit-evidence-2026-12-02.json) contains
sanitized, unsigned summaries. See also [the repair report](../AUDIT-FIXES.md),
[audit history](AUDITS.md) and [release-verification boundaries](RELEASE-VERIFICATION.md).

## Method, counts and confidence

The review used current source, selected source-extracted JavaScript fixtures,
an owned Python/PDB producer fixture, and serialization measurements. A
diagnostic reproduction establishes its stated mechanism, not a full
Tauri/WebView reproduction or every affected platform. P2 means a correctness,
recovery or ownership defect worth fixing before relying on that behavior; P3
marks lower-priority cleanup or policy precision. Effort estimates assume one
familiar maintainer and include focused regression work, excluding external
approval, hosted-run or platform-access waits.

| ID | Priority | Evidence and qualification | Original obligation follow-up |
|---|---|---|---|
| PF01 | P2 | Reproduced source fixture; requires malformed secure credentials | A11, A24 |
| PF02 | P2 | Reproduced source fixture; rejected over-limit sketch update | A08 |
| PF03 | P2 | Owned PDB producer plus source parser check; no integrated Tauri repro | A12 |
| PF04 | P2 | Source mechanism; Windows consent cancellation not exercised | A01, A22 |
| PF05 | P2 | Source concurrency mechanism; delayed-worker interleaving not reproduced | A22 |
| PF06 | P3 | Source exit-ownership inference; no process-exit directory capture | A32a |
| PF07 | P3 | Serialized-wire measurement; truncation/refusal policy remains open | A12 |
| PF08 | P3 | Source deadline inference; no timing or network-bypass reproduction | A27c |
| PF09 | P2 | Reproduced capture/preview/judgment fixture; standalone worker | A28a |

## Open runtime residuals

### PF01 — Empty secure tokens erase a valid fallback

[severity:P2] [state:open] [difficulty:easy] [effort:1–2h] [vector:nonempty-token-validation]

Source: [token validation](../src/lib/auth.ts#L15) and
[authoritative restore/deletion](../src/lib/auth.ts#L67).
The validator accepts empty access and refresh strings. A truthy restored
object then replaces the valid legacy pair and removes its recovery copy.
The isolated fixture observes that deletion with no migration write. This is
a malformed-storage condition, not evidence of remote credential theft.

**Fix vector:** Require nonempty access and refresh credentials before a secure
record becomes authoritative, and align the auth/profile validators on that
contract. Keep the valid legacy pair and its recovery copy when validation
fails; remove it only after its replacement is durable. Add empty and
whitespace credential fixtures, malformed secure records, and failed
replacement writes. Close when restoration either selects a usable pair or
reports a recoverable failure without deleting the only valid credentials.

### PF02 — Flushing an older sketch hides a rejected update

[severity:P2] [state:open] [difficulty:moderate] [effort:2–4h] [vector:live-versus-durable-scene-ownership]

Source: [rejected updates](../src/tmath/sketch.tsx#L84),
[flush success state](../src/tmath/sketch.tsx#L71) and
[unmount flush](../src/tmath/sketch.tsx#L131).
A 129-image snapshot exceeds the 128-file policy and shows Unsaved. Unmount
flushes the older one-element scene, clears the failure, and reopening restores
that old scene with the warning hidden. Rejecting over-limit input is expected;
acknowledging the older snapshot as recovery of the newer work is not.

**Fix vector:** Separate the latest live or rejected recovery snapshot from the
last validated and durable scene. An older-scene flush must not clear a failure
belonging to newer content. Preserve recoverable work within a stated memory
policy, or require explicit dismissal with export/reduction guidance when it
cannot be retained. Add over-limit update, unmount/remount, failed storage,
and subsequent valid reduction fixtures. Close when navigation cannot silently
replace an unsaved scene with an older successful snapshot.

### PF03 — Partial debuggee stderr corrupts PDB location framing

[severity:P2] [state:open] [difficulty:hard] [effort:8–16h] [vector:dedicated-debug-protocol-framing]

Source: [shared stderr wrapper](../src-tauri/src/debug.rs#L1083) and
[location parser](../src-tauri/src/debug.rs#L1095).
The owned PDB fixture writes stderr without a newline. Its next location shares
that line, for example `partial-log> ...`; the current prefix parser rejects it.
The producer/parser mechanism is reproduced, but startup/step behavior has not
been reproduced through the full Tauri command path for this case.

**Fix vector:** Give debugger control records an unambiguous channel or framed
encoding independent of arbitrary debuggee stderr. Preserve user diagnostics
separately, and make a missing or malformed location a bounded explicit error
rather than an unexplained wait or fabricated stop. Cover partial writes,
prompt prefixes, newline-free Unicode logs, record fragmentation and normal
location replies. Close with the owned producer fixture and real supported
Python startup/step sessions proving that target logging cannot consume or
misidentify protocol records.

### PF04 — Stop cannot settle an outstanding GDB consent owner

[severity:P2] [state:open] [difficulty:hard] [effort:8–16h] [vector:cancelable-request-owned-consent]

Source: [startup/candidate selection](../src-tauri/src/debug.rs#L854),
[synchronous consent dialog](../src-tauri/src/cph.rs#L1384) and
[request cancellation](../src-tauri/src/cph.rs#L2397).
Stop signals the request token, but a blocking Windows consent dialog has no
owned cancellation path. The job guard and temporary workspace can remain
held until the user answers; candidate probing may continue before later
cancellation checks. This is source-confirmed, not a Windows dialog reproduction.

**Fix vector:** Make consent an explicitly request-owned operation whose wait
and dialog lifetime can be cancelled without manufacturing approval. Stop must
dismiss or detach that owner's prompt, prevent later candidate probing, and
retain truthful busy ownership until resources settle. Keep the existing
default-deny consent boundary. Add a controllable dialog adapter and cancellation
barriers before, during and after consent, followed by a real Windows prompt
check. Close when cancellation releases the pending owner and cannot affect a
newer request.

### PF05 — A queued debug step can reach a replacement session

[severity:P2] [state:open] [difficulty:moderate] [effort:4–8h] [vector:session-owned-step-dispatch]

Source: [frontend step request](../src/lib/transport.ts#L232),
[blocking-worker admission](../src-tauri/src/cph.rs#L2390) and
[global session selection](../src-tauri/src/debug.rs#L1021).
Step does not carry the startup request ID. A worker delayed until after Stop A
and Start B selects whichever engine then occupies `SESSION`. Frontend guards
can discard the old snapshot but cannot undo a command sent to B. This
interleaving remains a source-based concurrency finding, not a barrier reproduction.

**Fix vector:** Carry the expected request/session ID through the step transport,
command and blocking worker. Compare it with the published engine owner while
holding the session lock, before sending any debugger command; reject stale
work explicitly. Preserve a deliberate compatibility rule for callers lacking
an ID. Add a deterministic worker barrier that queues A's step, replaces A with
B, then releases the old worker. Close when B's state is unchanged and ordinary
owned stepping still works.

### PF06 — Idle static debugger sessions lack explicit exit cleanup

[severity:P3] [state:open] [difficulty:moderate] [effort:3–6h] [vector:explicit-bounded-exit-shutdown]

Source: [static session owner](../src-tauri/src/debug.rs#L512),
[session shutdown](../src-tauri/src/debug.rs#L492) and
[application exit callback](../src-tauri/src/main.rs#L973).
Exit invokes CPH cleanup but does not explicitly take and shut down the idle
debugger session. Windows Job-handle closure may kill its engine, while the
session's deferred directory cleanup has no explicit exit owner. No dedicated
process-exit/temp-directory capture was performed for this residual.

**Fix vector:** Explicitly cancel and take the debugger session during application
shutdown, run bounded engine termination and verified child cleanup, then clean
the CPH state. Avoid holding an unrelated active-job mutex while waiting, and
do not delete a workspace still owned by an unverified live child. Add idle GDB
and PDB exit fixtures, active-step shutdown and termination-failure coverage.
Close with real process-exit observations showing that owned engines terminate
and their temporary directories are removed or reported as retained.

### PF07 — Locals producer limits exceed the PDB wire fence

[severity:P3] [state:open-policy] [difficulty:moderate] [effort:2–4h] [vector:serialized-wire-budget-policy]

Source: [locals producer](../src-tauri/src/debug.rs#L1149),
[line cap](../src-tauri/src/debug.rs#L471) and
[explicit oversized-reply refusal](../src-tauri/src/debug.rs#L1160).
Evaluating the fixed producer with 140 owned locals yields **283,665 UTF-8
wire bytes**, above the **262,144-byte** line fence, despite staying under its
row/value character limits. The current parser explicitly refuses oversized
marked replies. The open decision is graceful truncation versus documented
refusal; this is not an unbounded-memory or silent-success allegation.

**Fix vector:** Define the supported locals contract in serialized UTF-8 bytes,
including marker, JSON quoting and escape expansion. Either truncate complete
rows before emission with a truthful flag, or document and test the deliberate
bounded refusal. Keep the consumer fence and malformed-reply errors. Add ASCII,
quoted and Unicode values around both limits, including the measured fixture.
Close when producer and consumer policies agree and oversized frames cannot be
mistaken for complete, successfully truncated locals.

### PF08 — Client-cache publication can cross the asset deadline

[severity:P3] [state:open] [difficulty:moderate] [effort:3–6h] [vector:deadline-checked-cache-publication]

Source: [pinned client construction/cache](../src-tauri/src/main.rs#L229) and
[deadline-bounded send](../src-tauri/src/main.rs#L317).
DNS can resolve before expiry, followed by synchronous client construction and
cache publication after the deadline. Public IP literals also skip the resolver
deadline check. The cache may warm after caller expiry, but the send remains
bounded by `timeout_at`. No timing reproduction, transport bypass, SSRF or
address-pinning bypass was established.

**Fix vector:** Check the shared operation deadline before client construction,
after any blocking/cache-lock interval, and immediately before publication or
return. Apply the same rule to public IP literals and cache hits. Avoid
publishing work whose caller already expired, while retaining validated-address
pinning and the send/body deadlines. Add a controlled clock/resolver/client-build
barrier rather than relying on public DNS timing. Close when expired operations
cannot update the cache or initiate subsequent work, with ordinary cache reuse
still covered.

### PF09 — Worker UTF-8 decoding removes a meaningful leading BOM

[severity:P2] [state:open] [difficulty:moderate] [effort:2–4h] [vector:byte-faithful-worker-decoding]

Source: [capture and preview decoders](../scripts/worker-output.mjs#L17) and
[judgment comparison](../scripts/delcc-worker.mjs#L65).
The default decoder strips a leading UTF-8 BOM. The portable fixture observes
U+FEFF become `a` at the beginning of `answer`, with no truncation; comparison
can falsely accept BOM-prefixed output or reject an expected BOM. This concerns
the standalone worker, not a reproduced native CPH judgment.

**Fix vector:** Decode retained output without silently removing a leading BOM,
and use the same byte-faithful policy for previews. Keep incomplete trailing
UTF-8 suppression limited to genuine truncation, with the existing explicit
truncation marker. Add expected/actual combinations with and without a BOM,
split-byte boundaries, invalid UTF-8 and capped output. Close when decoded
output preserves meaningful leading characters and judgment follows the stated
whitespace normalization policy rather than an incidental decoder default.

## Completed publication fixes

These four completed publication items are separate from the nine open runtime
residuals and their six-P2/three-P3 totals. Their priorities describe publication
impact. None demonstrates a hosted workflow dispatch or signed release.

### PUB01 — Valid workflow context for build initialization

[severity:P2] [state:completed] [difficulty:easy] [effort:1–2h] [vector:workflow-context-validity]

Source: [first PowerShell initialization step](../.github/workflows/build-evidence.yml#L18).

**Completed fix/evidence:** Removed the invalid runner-context expression from
job-level environment configuration. The first PowerShell step now derives the
target directory from the runner environment, exports `CARGO_TARGET_DIR` through
`GITHUB_ENV`, and checks the source-byte Git configuration command before
checkout. This corrects workflow initialization; immutable checkout and optional
provenance were pre-existing surrounding controls. Local workflow/source and
PowerShell validation support the change. Hosted dispatch, artifact production
and publisher signing remain separate, unexecuted proofs.

### PUB02 — Versioned exclusion of local audit scratch

[severity:P3] [state:completed] [difficulty:easy] [effort:1–2h] [vector:versioned-evidence-exclusion]

Source: [repository ignore rule](../.gitignore#L6).

**Completed fix/evidence:** Added the repository-owned exclusion for local audit
scratch and build receipts, so a fresh clone inherits the publication boundary
without relying on private Git configuration. Public documentation points to
sanitized portable summaries rather than treating ignored workspace files as
available downloads. Current ignore and link checks validate this packaging
change. They do not prove every historical object is free of private data, and
they do not turn an unsigned summary into independent build provenance.

### PUB03 — Reconcile coding-agent build, sink and advisory contracts

[severity:P3] [state:completed] [difficulty:moderate] [effort:2–4h] [vector:agent-contract-reconciliation]

Source: [destination-specific escaping](../AGENTS.md#L22) and
[build/gate discipline](../AGENTS.md#L31).

**Completed fix/evidence:** Updated `AGENTS.md`, the coding-agent entry point, to
match current build and contributor contracts. It now enumerates the affected
gate battery and four offline browser suites, preserves Vite-before-Cargo and
seven-file version discipline, specifies raw versus HTML translation sinks, and
states the production high/critical advisory threshold with real exit-status
handling. Source review checks agreement with BUILDING, CONTRIBUTING and CI.
This documentation repair does not certify minimum-version tools, hosted jobs
or unexecuted platform behavior.

### PUB04 — Publish a portable, qualified register and evidence record

[severity:P3] [state:completed] [difficulty:moderate] [effort:3–6h] [vector:portable-qualified-audit-evidence]

Source: [public register](audit-remediation-register-2026-12-02.json),
[unsigned evidence](audit-evidence-2026-12-02.json) and
[reconciled root ledger](../AUDIT-FIXES.md).

**Completed fix/evidence:** Published all 95 original obligation bodies and
metadata with implementation states and PF follow-ups, alongside sanitized
unsigned evidence summaries. The root ledger replaces private-only navigation
and stale all-clear language with these portable artifacts and explicit proof
limits. JSON integrity, ID/count and local-link checks support the packaging;
they do not close all verification branches. Historical provenance, upstream
notices, platform execution, signing and independent reproducibility retain
their separate qualifications instead of inheriting the passing local gates.

## Portable diagnostic reproduction

After installing the repository's declared development dependencies and using
a supported Node/Python environment:

```sh
node tools/audit-repros-2026-12-02.mjs
python tools/audit-pdb-repros-2026-12-02.py
```

The [JavaScript tool](../tools/audit-repros-2026-12-02.mjs) reproduces PF01,
PF02 and PF09. The [owned PDB tool](../tools/audit-pdb-repros-2026-12-02.py)
reproduces PF03's producer/parser mismatch and PF07's wire-budget measurement.
Their assertions intentionally confirm current defects or policy mismatches;
**exit 0 is a successful diagnostic reproduction, not a regression pass**.
They use owned fixture data and do not log in, contact the judge, or start the
application. Full Tauri consent, scheduling, exit and WebView behavior need
separate evidence.

## What remains outside this audit's proof

- The 95-item register includes fixes, hardening, verification and maintenance.
  Implemented source and scoped passes are distinct from universal closure;
  original-to-PF mappings retain the new exceptions. Its verification branches
  remain open where the required authority was not observed.
- Earlier gate counts are dated receipts for selected fixtures. Broader
  account/navigation/locale/keyboard/editor matrices, real WebView reload and
  stream ownership, graph responsiveness, and native cancellation barriers are
  not proved by these five diagnostics.
- Minimum-version execution, Linux/macOS runtime behavior, hosted CI,
  independent reproducibility, Authenticode signing, and historical
  binary/source/remote-object provenance require their own evidence. Unsigned
  local receipts and an optional GitHub provenance job do not substitute for it.
- Upstream dependency advisories, package notices, asset licensing/provenance
  and upstream rendering compatibility retain the dated and target-specific
  qualifications in [SECURITY.md](SECURITY.md) and the release-verification
  record. This audit neither clears all upstream risk nor changes the disclosed
  compile/debug execution posture.

No runtime residual in this report is marked fixed, no release is claimed, and
no broader “clean” verdict follows from publication of this audit.
