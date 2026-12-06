# SUCCESSION.md — if you are reading this after the maintainer left

*Người dùng Việt Nam? Xem [SUCCESSION.vi.md](SUCCESSION.vi.md).*

This file exists for the day the person who built delcc graduates and moves on.
Projects like this die when the story lives only in one head. Everything that
matters is written down here and in the files it points to. If something is not
written down, treat it as not existing — and fix that by writing it down.

## What delcc is, in one paragraph

delcc is an independent, inspectable desktop client for the TMATH competitive
programming judge (`oj.tmathcoding.vn`). It uses the judge's documented public
API and the additional network services listed in SECURITY.md. It has no
telemetry, analytics or crash reporting. The network inventory is the contract.
[SECURITY.md](SECURITY.md)

It exists because the
official client is closed-source, and some of its users wanted one they could
read, audit, and fix. It started as a small mitigation experiment and snowballed.
That is the whole story — you lose nothing by starting here.

## Read order for a new maintainer

1. [README.md](../README.md) — what this is, how to run it, the versioning law.
2. [ARCHITECTURE.md](ARCHITECTURE.md) — how the pieces fit and why they are that way.
3. [BUILDING.md](BUILDING.md) — toolchains, per-platform notes, release gates.
4. [SECURITY.md](SECURITY.md) — the honest-client contract and the current threat model.
5. Git history, pull requests and [AUDITS.md](AUDITS.md) — published changes,
   adjudications and their verification boundaries.
6. [CONTRIBUTING.md](../CONTRIBUTING.md) and [AGENTS.md](../AGENTS.md) — contribution
   and agent guidance, with the executable gates in the
   [CI workflow](../.github/workflows/ci.yml).
7. The live OpenAPI specification is the public, read-only API contract.
   [OpenAPI](https://oj.tmathcoding.vn/api/v3/openapi.json)

The maintainer's `todo.md` ledger, `states.md` and API mirrors
(`../docs/api-docs.md` and `../tools/openapi-frontend.json`) are optional private
handoff material. A fresh clone contains the public sources above. Record
successor-critical decisions in public commits, PRs and docs after removing
private workspace details.

## The trees (layouts)

- **tmath** (`src/tmath/`) — the parity lane, the one users run today. It mirrors
  the official client's information architecture and visual language so a switch
  between the two costs nothing. Where official behavior matters (avatars,
  contest flow, deadlines), delcc matches observed behavior; the reasoning for
  each behavior is carved into comments in the code.
- **baseplate** (`src/main.ts`, layout `baseplate`) — the original stable tab UI.
  Keep it working; it is the fallback when the parity lane drifts.
- **wip** (`src/main.ts`, layout `wip`) — early iteration of an original home
  grid. Kept for reference.
- A future fully original UI is anticipated: a tree where the maintainer is free
  of parity constraints. Nothing is staged yet; when it exists, document it here.

## The non-negotiables

These are the identity of the project. A successor who breaks these has forked
it in spirit, whatever the repo says:

1. **No telemetry. Ever.** The network surface in SECURITY.md is closed. Any
   change that adds a network call must update that file in the same commit.
2. **No undocumented behavior.** delcc does only what its user can read in its
   source and in the API contract. No hidden endpoints, no stealth features.
3. **Honesty about its own gaps.** Known weaknesses are documented (see
   SECURITY.md — e.g. tokens at rest), not hidden. A user-first client tells the
   user where the bodies are buried.
4. **The versioning law** in README.md, including the two-spellings rule and the
   pipe-eaten-exit warning. It exists because it was violated once and cost a
   night.
5. **The license**: PolyForm Noncommercial 1.0.0 (pass #75, was CC BY-NC-SA
   4.0) — non-commercial only, written for software, explicit patent grant.
   Honest note: PolyForm has no ShareAlike clause, so a fork may keep its
   changes closed (it stays non-commercial); the forced-open-fork property of
   the old CC SA is gone. If that property is ever needed again, the planned
   revisit is the Fair Core License family.
6. **The change record.** Record what changed, why, the source commit and the
   relevant checks in commits and PRs. The maintainer also keeps a private
   `todo.md` ledger with build hashes and local context.

## Release ritual (as practiced)

1. Record the release scope and exact source commit in its PR or release notes.
   The maintainer may also retain a private ledger entry.
2. Run the current gates and preserve their real exit statuses.
   [BUILDING.md](BUILDING.md)
3. Bump all seven version carriers under the two-spellings rule.
4. Stage the binary, bilingual README, zip and full SHA-256 hashes. Record tool
   versions and the checks supporting any artifact claims.
   [RELEASE-VERIFICATION.md](RELEASE-VERIFICATION.md)
5. Publish the authorized release using the current contributor procedure and
   update the public feature or limitation docs when their subjects change.
   [CONTRIBUTING.md](../CONTRIBUTING.md#cutting-a-release)

## On the origin (for context, not for mileage)

The official client's users were tired; nobody was willing to write an
alternative. delcc's author was one of those users, started with a mitigation
experiment, got the OpenAPI spec, and built outward. Along the way the project
accumulated a methodology: observe real behavior, document it, implement it
cleanly against the public contract, write the reasoning into the code where the
next person can find it. That methodology — not any particular feature — is the
thing worth inheriting.

## If the maintainer disappears tomorrow

You can fork delcc under **PolyForm Noncommercial 1.0.0** for the permitted
purposes defined in the license. It includes noncommercial-purpose restrictions
and notice obligations. It permits the licensor to grant other licenses, and
contains no requirement to publish a fork's source. Public inspectability comes
from publishing this repository. The license text governs the permissions.
[LICENSE](../LICENSE)

Use the public read order above to establish the current source and open work.
Record your changes and validation in commits and PRs so the next maintainer
can continue from that published history.

A note on the epigraph in the README — *"and in that light, I find
deliverance"*: it was the founder's, borrowed from something they loved, kept
because it fit. You are allowed to keep it, or to add your own line beneath it.
Succession is also that.
