# SUCCESSION.md — maintaining delcc after a handoff

*Tiếng Việt: [SUCCESSION.vi.md](SUCCESSION.vi.md).*

This is the public handoff guide for the person who maintains delcc next. It
records the project's purpose, standing rules and routes to the evidence. A
guide can be incomplete: check the current source and Git history, and record
missing decisions where the next contributor can find them.

## What delcc is

delcc is an independent desktop client for the TMATH competitive programming
judge (`oj.tmathcoding.vn`), with publicly inspectable source. It uses the
judge's documented public API and the additional services inventoried in
[SECURITY.md](SECURITY.md). The project prohibits telemetry, analytics and
crash reporting. Any change to its network surface needs the maintainer's
decision and an accompanying inventory update.

The recorded motivation was to offer users a client they could read, audit and
repair. A small mitigation experiment grew into the current application. That
history explains the project; it does not establish that every current feature
matches the official client or that every supported environment has been tested.

## Read order for a new maintainer

1. [README.md](../README.md) — purpose, current source features, limitations and
   versioning. Distinguish the source version from a published executable.
2. [ARCHITECTURE.md](ARCHITECTURE.md) — frontend layouts and native components.
3. [BUILDING.md](BUILDING.md) — toolchains, build order, platform limits and gates.
4. [SECURITY.md](SECURITY.md) — network inventory, local data, execution risks and
   remaining security work.
5. Git history, pull requests and [AUDITS.md](AUDITS.md) — dated findings,
   adjudications and the checks that support them.
6. [CONTRIBUTING.md](../CONTRIBUTING.md) and [AGENTS.md](../AGENTS.md) — contributor
   and agent rules. Compare them with the executable
   [local gate runner](../scripts/check.mjs) and [CI workflow](../.github/workflows/ci.yml).
7. [AUTOMATIC-UPDATES.md](AUTOMATIC-UPDATES.md) and
   [RELEASE-VERIFICATION.md](RELEASE-VERIFICATION.md) before producing or
   publishing an executable.
8. The [public OpenAPI specification](https://oj.tmathcoding.vn/api/v3/openapi.json)
   when checking the judge API contract.

The maintainer's `todo.md`, `states.md`, API mirrors and release staging are
private workspace material and may be unavailable in a fresh clone. They are
useful additional evidence when supplied, not prerequisites for reading the
public source. Record decisions needed by successors in public commits, PRs
and docs after removing credentials and other private details.

## The layouts

- **tmath** (`src/tmath/`) is the default layout selected through
  `DELCC_LAYOUT=tmath`. Its information architecture and visual language aim
  for official-client parity. Observed behaviors and deliberate differences
  have their own evidence and limitations; this is not a blanket parity claim.
- **baseplate** (`src/main.ts`, `DELCC_LAYOUT=baseplate`) retains the original
  tab interface. Preserve its supported behavior when changing shared code;
  do not assume it is a feature-equivalent fallback for `tmath`.
- **wip** (`src/main.ts`, `DELCC_LAYOUT=wip`) retains an experimental home-grid
  interface for reference. Its profile and authentication paths also need
  regression coverage when shared code changes.

A future original interface is a project direction, not a fourth implemented
layout. A layout selection, a successful build and a tested user flow are
different claims; state which one the evidence establishes.

## The non-negotiables

1. **No telemetry, analytics or forced updates.** Automatic executable updates
   are opt-in. Keep their behavior and the separate release-notice check
   accurately described in the network inventory.
2. **No hidden behavior or invented endpoints.** Implement real flows against
   the documented API contract. An unfinished feature belongs in the
   limitations, with its actual state visible to users.
3. **Be explicit about risks.** Windows Run limits writes with a restricted
   LOW-integrity token; it still permits reads and network access. Compilation,
   debugging and distributed-worker jobs run with the user's permissions.
   Native execution approval does not make them a complete sandbox. Local
   credential and recovery stores have different platform/privacy limits;
   use [SECURITY.md](SECURITY.md) for those details.
4. **Preserve the versioning law.** The five manifests/lockfiles and both
   READMEs carry the version in their documented machine and human spellings.
   Keep all seven consistent. A fix to an already published release needs a
   new version. Preserve real command exit statuses when checking a build.
5. **Preserve the license and project identity.** The current license is
   [PolyForm Noncommercial 1.0.0](../LICENSE). Its text governs permissions,
   purpose restrictions and notice obligations; it does not require publishing
   a fork's source. A license or branding change requires an explicit
   maintainer decision. Historical ideas about other licenses are not an
   adopted licensing plan.
6. **Keep a usable change record.** Record the change, its reason, exact source
   commit and relevant verification in commits and PRs. Date audit findings
   and distinguish repairs from untested claims, local results from hosted
   results, and source checks from executable verification.

## Release handoff

1. Obtain the maintainer's release instruction. Select and version the intended
   source, update the seven version carriers and bilingual feature/limitation
   docs, then run the applicable gates on that source.
2. Record the full source commit, tool versions, layout, native features, build
   mode and actual command statuses. The frontend must be built before Cargo
   embeds `dist`.
3. Follow [RELEASE-VERIFICATION.md](RELEASE-VERIFICATION.md) to produce the
   executable, archive, hashes, detached update signature and accompanying
   evidence. The manual build-evidence workflow does not publish a Release.
4. Verify that downloaded/staged assets match the intended source and each
   claimed signature or attestation. An update signature, GitHub provenance,
   Windows publisher signing and an independent reproducible build establish
   different properties; do not substitute one for another.
5. Publish the authorized release and its complete matching asset set. Preserve
   the verification record and distinguish it from any older local preview.
   See [CONTRIBUTING.md](../CONTRIBUTING.md#cutting-a-release).

Signing keys, GitHub permissions and account credentials are separate
operational assets. They are intentionally absent from Git. A successor must
arrange an authorized handoff or an explicit replacement/trust-migration plan;
cloning this repository alone does not confer release-signing authority. Never
put a private key or token into a public handoff record.

## Continuing the project

The useful method is to observe real behavior, record the evidence, implement
against the public contract and leave the reasoning close to the code. A
historical probe or passing fixture has a date and scope. Recheck a relevant
assumption when the judge, toolchain or platform changes. Do not erase a dated
audit because a later repair supersedes it; link the repair and its evidence.

If the current maintainer leaves, use the public read order to establish the
source state and remaining work. Forking and redistribution remain subject to
[LICENSE](../LICENSE); public inspectability comes from publishing this
repository. Record your changes and validation so the next maintainer can
continue from the published history.

The README epigraph is part of the founder's recorded history. Preserve that
context when editing it, and treat any change to project identity as a
maintainer decision.
