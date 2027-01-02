# Verify a delcc download and its build record

*Tiếng Việt: [RELEASE-VERIFICATION.vi.md](RELEASE-VERIFICATION.vi.md).*

Current public receipt: [v0.3.64a-alpha, January 2, 2027](RELEASE-2027-01-02.md).
It records the exact-source Windows x64 build, version-bound update signature,
constrained GitHub provenance and verification of all seven public downloads.
The [v0.3.63a-alpha receipt](RELEASE-2027-01-01.md) and the internal candidate
below remain separate historical records. A later source or documentation
commit does not retarget or revalidate a previously downloaded executable.

## Before execution

Use `delcc.exe`, the versioned ZIP asset and `hash.txt` from the exact same
release. Use the exact asset name shown on the release page; for
`v0.3.64a-alpha`, the ZIP asset is
`delcc-v0.3.64a-alpha.zip`. `hash.txt` contains only the executable SHA-256; it
does not contain the ZIP digest. In PowerShell:

~~~powershell
Get-FileHash -LiteralPath .\delcc.exe -Algorithm SHA256
Get-FileHash -LiteralPath .\delcc-v0.3.64a-alpha.zip -Algorithm SHA256
Get-Content -LiteralPath .\hash.txt
Get-AuthenticodeSignature -LiteralPath .\delcc.exe | Select-Object Status, StatusMessage, SignerCertificate
~~~

Compare all 64 hexadecimal digits: check `delcc.exe` against `hash.txt`, and
check the ZIP against the digest shown for that exact release asset or in its
release notes. Stop if an expected digest is absent or differs. Matching bytes
confirm agreement with the published digest; obtaining both through the same
compromised channel would not authenticate the publisher. Publisher signing is
not configured. `delcc.exe.sig` is a separate version-bound update signature,
not a Windows publisher signature; the native updater checks it using the
embedded public key. The public receipt records verification of those exact
bytes, not of another build sharing their version label.
Inspecting Authenticode reports the file's actual status; no SmartScreen reputation,
trusted publisher signature or Windows catalog membership is promised here.
Do not infer an executable's source commit from its version string alone.

## Maintainer build evidence

Build from the intended full Git commit with clean tracked source and both
committed lockfiles. Use Node 22 LTS ≥ 22.13.0 or Node ≥ 24.0.0, Rust ≥ 1.90.0, npm ci and cargo --locked;
record exact tool versions, target, layout, feature selection and actual gate
exit codes. Build Vite before Rust. Stage the resulting executable, then create
the zip and calculate separate SHA-256 values for both exact final files.
Do not overwrite a hash record with a hash of a different build under the same name.

The manually dispatched .github/workflows/build-evidence.yml checks out its
full GitHub source SHA with persisted checkout credentials disabled, runs its
listed source gates/native checks, builds Windows tmath, and uploads an artifact
containing delcc.exe, delcc.zip, hash.txt, checks.json, toolchain.txt and
build-evidence.json. The default build job only reads repository contents and uploads CI artifacts;
it does not request OIDC or publish a release. On `main` a separate job using the
restricted `updater-signing` environment checks the executable against the build
record, then uploads `delcc.exe.sig` as a separate artifact. A missing environment
secret fails the main signing job. No application dependencies are installed on
that signing runner. Match both artifacts to the same run. This is not Authenticode.
Dispatch input attest_provenance defaults to true. Keeping it enabled runs a
separate dependent GitHub provenance job; only that job has contents:read,
id-token:write and attestations:write. It uses the immutable actions/attest
revision pinned in the workflow and create-storage-record:false. That separate
job publishes GitHub attestation metadata, uses no code-signing secret and still
does not publish a release. A release never automatically dispatches this flow.
The default unsigned Windows workflow completed successfully on the hosted runner
for source commit 30f660838380e0dcaefa331d589cca032359bdb6 in run 48478288502.
That historical run validated the default artifact path only. Provenance was
not enabled then. The current verified path is linked above.

`scripts/write-build-evidence.mjs` requires the checkout root and a nonempty
tracked file list. It refuses dirty tracked files or index, a mismatched
`GITHUB_SHA`, or a changed HEAD at the final check. It records the full
commit and tree, exact tracked-file byte hashes,
artifact byte hashes, explicit successful commands and a toolchain-file hash.
Source hashes describe checkout bytes after `.gitattributes` processing.
The Excalidraw `LICENSE-*.txt` notices intentionally check out as CRLF on
every host while their Git blobs retain LF. For future builds, compare
against a clean exact-source checkout with its attributes applied; a raw
Git-blob comparison alone cannot validate those five source-file hashes.
It refuses an existing output file. Only allowlisted CI metadata is included;
it does not dump environment variables, credentials or user profiles. Its record
covers tracked checkout bytes, not untracked files. npm dependencies and Rust
crates remain tied to their lockfiles, not proved benign by this manifest.

## Optional GitHub provenance verification

For the exact public **v0.3.64a-alpha** assets, run the following in a
`sh`-compatible shell with GitHub CLI installed, from a parent directory that
does not yet contain `delcc-v0.3.64a-alpha-verify`. The download does not replace
an executable in the current directory. Each failed command stops the script
with its real exit status.

~~~sh
source_sha=0cb96b32ef114187a71d04e77da36d5307744c16
verify_dir=./delcc-v0.3.64a-alpha-verify
gh release download v0.3.64a-alpha --repo afalseskybroken/delcc \
  --dir "$verify_dir" --pattern delcc.exe \
  --pattern delcc-v0.3.64a-alpha.zip --pattern build-evidence.json || exit "$?"
for artifact in delcc.exe delcc-v0.3.64a-alpha.zip build-evidence.json; do
  gh attestation verify "$verify_dir/$artifact" --repo afalseskybroken/delcc \
    --signer-workflow afalseskybroken/delcc/.github/workflows/build-evidence.yml \
    --signer-digest "$source_sha" --source-digest "$source_sha" \
    --source-ref refs/heads/main --deny-self-hosted-runners || exit "$?"
done
~~~

This pins the released binary's source and signer, **not** the later
documentation commit or current `main`. The versioned ZIP preserves the
workflow's original archive bytes, so its digest can verify against the
attested `delcc.zip` subject despite the public filename. This checks three
attested public assets; it neither launches the application nor verifies its
separate update signature. See the exact release receipt above for all seven
public files and their distinct checks.

After a successful dispatch with attest_provenance enabled, verify the
exact files downloaded from that workflow artifact using GitHub CLI (repeat for
each artifact). The workflow artifact names its archive `delcc.zip`; this differs
from the versioned ZIP asset published on a Release. The current public release
has verified GitHub provenance; its exact-source receipt is linked above.

The following workflow-artifact example pins the v0.3.63a-alpha build's full
source and signer revision. For another build, use its independently selected
full source/workflow revisions; do not substitute the current branch head.

~~~sh
source_sha=a75e60e315401480b04e8dba9b02414adbfd93c4
for artifact in delcc.exe delcc.zip build-evidence.json; do
  gh attestation verify "./$artifact" --repo afalseskybroken/delcc \
    --signer-workflow afalseskybroken/delcc/.github/workflows/build-evidence.yml \
    --signer-digest "$source_sha" --source-digest "$source_sha" \
    --source-ref refs/heads/main --deny-self-hosted-runners || exit 1
done
~~~

The public versioned ZIP has the same archive bytes as that run's `delcc.zip`,
as recorded in the release receipt. If verifying public downloads, use its
actual versioned filename in the loop. Keep the verifier's real exit status.

Check that the verified repository, source SHA and workflow identity match the
intended build-evidence.yml run; a valid attestation from a different workflow
is not the claimed build. GitHub provenance binds artifact digests to a GitHub
workflow identity. It does not provide a Windows Authenticode publisher signature,
SmartScreen reputation or independent reproducibility. Disabling provenance
produces no attestation, so verification of those outputs should fail. The new
default does not retroactively attest older builds; each build and its actual
verification need their own receipt, including the current public receipt above.

## What remains unproved

The JSON record alone is unsigned local build evidence. Only a separately verified
optional GitHub attestation adds workflow provenance; neither is Windows publisher
authentication. It only records that job's commands; the
normal CI browser/advisory/Linux/feature jobs remain separate coverage. It does
not prove independent reproducible builds, the provenance of an older downloaded
binary, historical remote-object availability, a current RustSec/npm advisory
clearance, a host's trust store or live network behavior. To claim reproducibility,
perform independent builds with the same source, tools, target, features and inputs,
then compare artifact bytes and explain any difference. Do not infer that result
from two source hashes or matching version labels.

See [automatic updates](AUTOMATIC-UPDATES.md) for the opt-in setting, signed portable assets and exit-time installation.

December 31: signing uses a fresh Linux runner and a single integrity-checked
locked native Tauri package. The key is scoped to its signing step. This workflow
requires an actual successful dispatch before any hosted signing/provenance claim;
the historical unsigned run above does not prove the new path.

## Verified internal candidate — December 31, 2026

The first verified build/signing/provenance run is
[52934357787](https://github.com/afalseskybroken/delcc/actions/runs/52934357787),
source 00f6f1b5771c716eea8110003b692351ddc2e88c. All three jobs passed. The
actual downloaded EXE passed the embedded production-key signature/version check;
all 269 source hashes match Git, and the ZIP's EXE matches byte-for-byte. GitHub
CLI verified EXE, ZIP and build-record attestations with --signer-workflow,
--source-digest, --source-ref refs/heads/main and --deny-self-hosted-runners.
See [the assessment receipt](ASSESSMENT-2026-12-31.md) for digests and limits.
This internal artifact was not published as a Release. At that December 31
checkpoint the December 11 public release lacked this workflow's update
signature/provenance. The later v0.3.63a-alpha receipt above supersedes that
publication status with a distinct repaired-source build.

January 1, 2027: this candidate contains the linked-image regression R1.
[Assessment wave 3](ASSESSMENT-2027-01-01.md) records the repair and GDB fixture
correction. These historical signatures and attestations verify the old bytes
and source; rebuild from the repaired source before any future release.
