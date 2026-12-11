# PR #5 audit probe pack

This directory retains the two files supplied with the December 9, 2026
Claude Sonnet 5.5 PR #5 verification: `cph_probe_pack.rs` and its attributed
Linux comparison summary, `AB-RESULTS-main-vs-PR5.txt`.

The Rust file is an opt-in test module intended to be appended to
`src-tauri/src/cph.rs` for a local investigation. It is not included in normal
builds or CI. Its cases start a local Python debug session and exercise hostile
output, forged protocol frames, control-stream interference and parser depth.
Use a disposable checkout and set `DELCC_TEST_PYTHON` to an explicit Python
interpreter before running it. The pack prints observations; it does not assert
all reported expected outcomes and is not a release gate. The repository's
asserted `production_pdb_*` smokes remain the regression gates.

The summary contains small-sample Linux measurements. The raw per-run logs were
not supplied, and these figures were not independently rerun during this
adjudication. Read the summary as attributed evidence, not as a fresh test
receipt or a Windows result. The same-process nonce-forgery limitation is
documented in `docs/SECURITY.md`.
