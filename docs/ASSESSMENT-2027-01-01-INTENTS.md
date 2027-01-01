# January 1, 2027 assessment — historical submission-intent work

*Tiếng Việt: [ASSESSMENT-2027-01-01-INTENTS.vi.md](ASSESSMENT-2027-01-01-INTENTS.vi.md).*

The historical `ws-196-intents` checkout contains an unfinished version of
pending contest-submission recovery. This review compares its committed base
`bb76c1fae8e64144ec8a77f0c8629843b593a478` and dirty changes with main
`4046ab70762dac84efb56f62f6360a8684a44133`. The feature itself is already in
main through `4c42114` and the follow-up `5dd4023`; later changes strengthened
eligibility checks, ownership and ambiguous-response handling. The useful
remaining change concerns preservation of the local recovery store. Source
remains **0.3.64-alpha, unreleased**. Existing binaries are unchanged.

## Adjudication

| ID | Finding and action | Severity / priority / effort |
| --- | --- | --- |
| INT-1 | Confirmed: invalid persisted recovery data can be treated as empty or partially filtered, then overwritten by a later save. Port strict read validation without reverting newer recovery logic. | Medium data-loss reliability / P2 / Small |
| INT-2 | Confirmed: the current save permits the same intent UUID under different owners or with changed retry data. Reject those collisions before writing. No exploit is established. | Low defensive integrity / P3 / Small |
| INT-3 | Historical UI, translations and API retry alias are already incorporated or superseded. No old UI hunk is merged. | No outstanding merge gap |
| INT-4 | Public/homework ambiguity has no documented receipt endpoint; the same-pane history acknowledgement does not establish durable uncertainty across remount. | Existing Medium reliability follow-up / P2 / Medium |
| INT-5 | Self-review: publishing the cache before an expiry-cleanup write settles lets that write race and overwrite a newer save. Delay cache publication until cleanup settles. | Medium data-loss reliability / P2 / Small |

**INT-1** `[repair][P2][small]`. Validate the complete persisted envelope before
publishing a cache or applying the existing age policy. Corrupt JSON, an
oversized value, an unsupported version, excessive record count, duplicate UUIDs
or an invalid row must reject the operation while preserving the original stored bytes. A
later save or acknowledgement must not turn that failed read into an empty
replacement. Keep the current concurrent-read sharing and serialized writes.
Apply the existing seven-day expiry policy only to structurally valid records;
expiry is separate from evidence that the judge accepted or rejected a submit.

**INT-2** `[repair][P3][small]`. Before replacing a record by UUID, check its
existing owner using the store's current account comparison. Reject a UUID
already held by another owner or with different contest, problem, language,
participation or source, and leave all records unchanged. Re-saving the same
payload is a no-op that retains the original timestamp and bytes. Keep
owner-filtered acknowledgement. This
protects local record association; it does not add a server authorization
guarantee. Retain the four-record, source-size and overall-byte limits, and test
the collision against persisted bytes as well as the visible owner-filtered
list. No credential, source or idempotency key belongs in diagnostics.

**INT-5** `[repair][P2][small]`. Keep the initial read shared until its optional
expiry-cleanup write has settled. A concurrent save must await that read instead
of observing a cache that lets it write newer data ahead of a delayed cleanup.
Publish the validated cache afterward, including the existing filtered view if
cleanup fails. The regression holds the cleanup write, starts a new save and
checks that only one write begins before release; after both finish, the new
record must remain in durable storage and survive a cache reset.

**INT-3** `[already-incorporated]`. Main already saves the exact contest retry
payload before sending, exposes explicit receipt lookup/resend and acknowledges
confirmed receipts. Its solver also checks active participation, eligibility,
allowed language and forbidden words, and prevents conflicting actions. The
historical generic-error cleanup could discard a record after an ambiguous
server outcome; main retains it unless there is a definite client rejection.
The old translation additions are present in all three locales and the shared
dictionary. Copying the historical UI would regress these later protections.

## Behavior and limits

The store contains sensitive source and contest metadata, not credentials.
Desktop storage uses the existing DPAPI-backed secure store; browser development
uses localStorage. Reads filter by the current username. Structurally valid
records remain subject to the existing seven-day/future-clock tolerance policy.
Expiry, successful receipt acknowledgement and deliberate local discard are
distinct removal reasons. Discard and expiry cannot cancel a judge submission.
See [SECURITY.md](SECURITY.md) for the storage and network disclosures.

An unreadable store requires deliberate repair or support investigation after
preserving its raw desktop file or browser-development localStorage value.
There is no automatic reset or dedicated recovery UI. A manual backup can
contain sensitive source and must stay out of public audit logs.

The repair adds no endpoint, retry scheduler or automatic POST. Explicit resend
keeps the saved payload and idempotency key; the server remains authoritative
about the receipt and eligibility. Local recovery cannot prove exactly-once
delivery. Public/homework submission uncertainty across navigation or remount,
packaged restart behavior and live server parity remain outside this repair.
The [wave 6 report](ASSESSMENT-2027-01-01-W6.md) retains the broader audit scope.

## Verification status

The focused shared regression suite passed **56/56**. Three independent
negative controls against the prior implementation detected the intended
defects. Coverage includes malformed, oversized, unsupported-version and
invalid-row stores; unchanged stored bytes after rejected operations; a
cross-owner or changed-payload UUID collision; delayed expiry cleanup followed
by a concurrent save; valid-record expiry; and normal save/list/acknowledge
behavior. Controlled secure-store fixtures exercise the production frontend
module; they do not prove native DPAPI restart behavior.

The full `npm run check` battery passed, exit 0 in 377.53 seconds: runtime,
TypeScript, lint/formatting, version/i18n, Markdown/session, shared 56, frontend
53, infrastructure, legacy 32, settings 7, graph 14, production build/asset
closure, all seven sequential headless browser suites and both npm advisory
gates. Asset closure checked 106 files and 237 references; both npm audits
reported zero vulnerabilities. The native source is unchanged; no new full
local native battery is claimed. The publication-time hosted checkpoint was
subsequently resolved: CI **53157300431** passed all ten jobs at published SHA
`3b816509b843a382243aa25505fb560e5d15f4ff`. Windows/Linux jobs executed build,
unit tests, PDB producer/wire, GDB, File I/O and Clippy; all five feature jobs,
RustSec, frontend and browser also passed. Historical green CI for `4046ab7` is
separate evidence. No new binary build or release is part of this repair.

January 1 follow-up: a separate
[durable-uncertainty implementation](ASSESSMENT-2027-01-01-UNCERTAINTY.md) targets
INT-4; its verification is still pending. This does not retroactively expand the
earlier intent-store repair or close the new follow-up before its gates pass.

## January 2 final follow-up receipt

The pending checkpoint above is historical. INT-4's source repair was published
as `6a42dd39180d8281afcb3d9c89c3779f33702d34`, followed by documentation
commit `8ff6de1ee01081d390460bfb716ab4a56a29a704`. Exact-source
[CI 53178029936](https://github.com/afalseskybroken/delcc/actions/runs/53178029936)
completed successfully with all ten jobs. Windows/Linux native build, tests,
PDB producer/wire, GDB, File I/O and Clippy steps succeeded; all five independent
feature jobs also succeeded. The [uncertainty report](ASSESSMENT-2027-01-01-UNCERTAINTY.md)
records the final local battery. Installed restart/feature switching, complete
route composition, independent-process/power-loss behavior and live judge proof
remain open. See the [January 2 adjudication](ASSESSMENT-2027-01-02.md) for
subsequent findings. Source `0.3.64-alpha` remains unreleased; no running binary
was replaced by these source publications.
