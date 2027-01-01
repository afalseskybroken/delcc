# Local testcase expectations and older saved cases

*Tiếng Việt: [TESTCASE-EXPECTATIONS.vi.md](TESTCASE-EXPECTATIONS.vi.md).*

This guidance applies to the unreleased 0.3.64-alpha source. It does not describe
an automatic migration or assert that an older installed binary has these rules.
The local runner's comparisons are separate from official judge results.

## What the Check control means

| Saved expectation | Editor state | Successful local execution |
|---|---|---|
| `null`, or no expectation field | Check off; expected-output editor disabled | Runs without an output comparison (`RAN`). |
| Empty string `""` | Check on; expected-output editor blank | Compares against no output: empty or whitespace-only output passes; non-whitespace output fails. |
| Nonempty string | Check on; expected output visible | Compares the actual output with the expected text. |

Comparison normalizes CRLF line endings and ignores trailing whitespace. Runtime
errors and time limits can still fail an unscored run. In the legacy interface,
Mock Submit scores only included cases that have a string expectation; it omits
unscored cases. The TMATH case runner likewise excludes unscored cases from its
accepted/total score, while still running the selected cases.

New manually added cases start unscored. Importing cases from judge submission
details now preserves a missing or non-string answer as unscored and preserves
an explicitly supplied empty string as a no-output check. Portable JSON imports
reject an invalid envelope and skip individual rows with invalid field types,
reporting them in the skipped count. Valid rows can still be added from that
same import; duplicates and rows beyond the 40-case limit are also skipped.

## Review old blank expectations before using them for scoring

Older defaults and submission imports could save `""` when there was no answer
to compare. An intentional no-output expectation has exactly the same stored
representation. The version-1 pool format records no reliable provenance that
can distinguish those meanings. Loading an old pool preserves its strings; it
does not infer intent, reset Check or silently convert empty strings to `null`.

The supported upgrade policy is deliberate review in the existing editor:

1. Open each problem whose old local cases you intend to reuse. In the default
   TMATH interface, open **Options** next to the input/output area to reveal
   **Local runner (CPH)**, then use **Export cases** to keep a backup before
   editing. The JSON export preserves input and expectation; it does not preserve
   case IDs, inclusion flags or per-case time/memory overrides. Case pools are
   stored by problem code and shared across layouts and accounts on that app
   profile.
2. Select each affected **Test case**, open its **Output** tab and review a blank
   **Expected output** with **Check** enabled. Turn **Check** off if you intended
   only to run the input without scoring. Leave it on if no output is the
   intended answer. Supply the actual answer if it is known. In the alternative
   legacy CPH panel, use the corresponding **check output (checked blank means
   no output)** checkbox beside that case.
3. Review any save-failure message before closing. Retain an export of edited
   cases if they could not be saved; do not assume an unsuccessful save survives
   an app restart. In the TMATH interface, **Export cases** includes the current
   in-memory cases when a save failure has left a recovery copy.
4. Run the reviewed cases and inspect the output and local score before using
   the pool for further checks. This review is a user decision, not a stored
   versioned acknowledgement. There is no automatic review prompt or migration
   completion marker.

Reimporting corrected data **appends** to the pool; it does not replace a previous
empty-string case. The same input with `null` and with `""` is intentionally two
different cases. If the old case was unintended, change its Check state or remove
it through the case editor. Editing an export and importing it back does not
remove the original record. The 40-case pool limit can also prevent additions.
Do not perform a blanket empty-string conversion: that would destroy intentional
no-output checks.

For reference, this portable version-1 pool contains all three supported states:

```json
{
  "format": "delcc-cases",
  "version": 1,
  "source": "example-problem",
  "cases": [
    { "input": "unscored input", "expected": null },
    { "input": "no-output input", "expected": "" },
    { "input": "scored input", "expected": "42\n" }
  ]
}
```

## Maintenance boundary

Any future versioned migration needs an explicit decision for ambiguous old
strings rather than guessing from timestamps, IDs or an absent field. Upgrade
fixtures should retain an old empty-string pool unchanged on load, exercise both
editor choices and their save/reload/export/import roundtrip, and show that a
corrected null reimport cannot silently remove an existing empty expectation.
The current schema and persistence are in [cph.ts](../src/lib/cph.ts); the default
editor is in [solve.ts](../src/tmath/solve.ts), the legacy editor/importer in
[main.ts](../src/main.ts), and output comparison in
[cph.rs](../src-tauri/src/cph.rs).
