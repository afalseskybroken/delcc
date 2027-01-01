# Automatic updates

Tiếng Việt: [AUTOMATIC-UPDATES.vi.md](AUTOMATIC-UPDATES.vi.md).

Settings → Advanced → Automatic updates offers delcc updates, disabled until you opt in.
The portable updater supports Windows x64; it does not provide updates for
other native targets or plain-browser development.
Changing this preference requires a native default-No confirmation. Checks run
at startup and every six hours while the app is visible. The native updater
downloads the Windows x64 portable executable and its version-bound signature
from this repository's GitHub Releases. It verifies content and version before
staging. Installation waits until you close delcc normally and keeps a
`.previous.exe` rollback copy beside your executable. It never restarts your
current session. Disabling the setting prevents installation of a staged update.

A release without the required signature cannot be installed automatically.
Destination write access is checked before download. A failed exit-time install
leaves a durable marker; Settings reports it next startup and waits for manual
Check now before clearing it. A protected folder shows its own failure state and
may require a manual update. The updater
never elevates. The helper is copied from the running app; downloaded bytes are
not executed as the helper. It checks its parent executable's path and original
digest, then re-verifies the download before replacement. Preparation failure
leaves the original file.

Update requests contact GitHub API, github.com release URLs,
objects.githubusercontent.com and release-assets.githubusercontent.com. They
contain no judge token, cookie or account identifier. The existing release
notice check is separate and remains available when automatic updates are off.
The updater disables automatic proxy use, checks the exact repository asset
URLs and permits only the listed HTTPS redirect hosts. Preparation caps the feed
at 1 MiB, the signature at 16 KiB and the executable at 64 MiB, with a 120-second
overall timeout. A network requiring a system proxy may need a manual download.
These restrictions and signatures do not prove the complete installed-app
update lifecycle or independent reproducible builds.

The first public release with this updater is [v0.3.63a-alpha](RELEASE-2027-01-01.md).
Earlier public releases and older internal builds with the same machine version
need a manual download to obtain those exact bytes.

## Maintaining signed releases

The public verification key is `src-tauri/updater.pub`. The private key is held
by the maintainer. Keep an independent protected backup outside Git and build
artifacts. For hosted signing, restrict the GitHub environment `updater-signing`
to the `main` branch and set its environment secret `DELCC_UPDATER_SIGNING_KEY`.
Do not set a repository-wide copy. Only manual evidence builds on `main` run
the separate signing job. It checks the build commit and executable digest
before signing. Download `delcc.exe.sig` from `delcc-update-signature-<SHA>`
and the matching executable from `delcc-unsigned-evidence-<SHA>` in the same run.
The signing runner fetches only the locked native Tauri signer package, validates
its SHA-512 and installs no application dependencies or lifecycle scripts. A
missing environment key fails main signing instead of producing a green unsigned
candidate. Environment branch rules do not imply a required human reviewer. Provenance
defaults on for the Windows build outputs; it is separate from the update
signature and does not add Windows Authenticode publisher signing.

Publish `delcc.exe.sig` beside the existing executable, ZIP and hash assets.
Sign the exact executable, binding the machine version from package.json:

```powershell
$machineVersion = node -p "JSON.parse(require('fs').readFileSync('package.json','utf8')).version"
if ($LASTEXITCODE -ne 0) { throw 'Could not read the source version' }
node node_modules/@tauri-apps/cli/tauri.js signer sign --app-version $machineVersion --private-key-path '<private-key-file>' delcc.exe
if ($LASTEXITCODE -ne 0) { throw 'Update signing failed' }
```

Run this from the exact clean release checkout against its staged executable,
using the protected private-key path. The placeholders are not literal paths.
Do not sign a historical executable using the current checkout's version.

The signature's trusted comment binds the binary version. The updater converts
the public tag spelling `v0.3.63a-alpha` to `0.3.63-alpha` for this comparison.
Never reuse a signature with another executable or version. A release asset hash
alone does not replace signature verification. Existing releases lacking the
new asset remain manually installable.

## Replacing a signing key

Keep a protected independent backup of the private key. If compromise is suspected,
disable the signing environment, remove affected release assets and investigate
before signing again. Clients pin the embedded public key: distributing a build
that trusts a new key requires a verified manual update when the old key is no
longer trusted. Update the public key, environment secret and verification receipt
together. Never re-sign an older executable as a newer version. Test fixtures use
a separate disposable key; its private half is discarded.
