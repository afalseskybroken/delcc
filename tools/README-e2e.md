# Historical live probe — retired

*Tiếng Việt: [README-e2e.vi.md](README-e2e.vi.md).*

`tools/delcc-e2e.py` is a compatibility entry point that prints a retirement
diagnostic and exits with status **2**, regardless of arguments. It reads no
configuration, opens no browser and sends no network requests. It does not
perform an end-to-end test. The obsolete example TOML template has been removed;
existing ignored `delcc-e2e.local.toml` files are not read, changed or deleted.
If you retained one, it may contain plaintext credentials; handle it as private
account material.

## Why the implementation was retired

The former script called the judge directly through Python HTTP libraries. It
did not execute delcc's webview, IPC or production transport. It hard-coded old
client headers and submission/polling shapes; its default phases could join a
contest after login. Submission had separate opt-in gates, but those did not
gate the earlier join. Poll exhaustion could return success without a terminal
verdict, and arbitrary error bodies were not a redaction boundary.

Those behaviors made its output unsuitable as current application verification.
The January 2, 2027 documentation adjudication retired the live implementation
rather than extending a separate client with its own authentication, replay and
receipt semantics. The historical implementation remains in Git history. Its
dated observations are evidence about their original source and environment,
not instructions to run the old script or proof of current server behavior.

## Supported checks and proof boundaries

Run `npm run check` from the repository root. Use `npm run check:native` when
native code changes, with the prerequisites in
[BUILDING.md](../docs/BUILDING.md). The
[local gate runner](../scripts/check.mjs) and
[CI workflow](../.github/workflows/ci.yml) define the actual checks, including
seven offline browser suites, separate platform/features and explicit native
smokes. The browser fixtures block external requests.

These gates do not establish a live submission, installed GUI restart, native
store migration or packaged update. A future live end-to-end probe needs a
separate reviewed scope, explicit account/mutation authorization and an honest
definition of terminal success. No replacement live runner is supplied here.
