# Automatic updates

Tiếng Việt: [AUTOMATIC-UPDATES.vi.md](AUTOMATIC-UPDATES.vi.md).

Settings → Advanced → Automatic updates offers delcc updates, disabled until you opt in. Checks run
at startup and every six hours while the app is visible. The native updater
downloads the Windows x64 portable executable and its version-bound signature
from this repository's GitHub Releases. It verifies content and version before
staging. Installation waits until you close delcc normally and keeps a
`.previous.exe` rollback copy beside your executable. It never restarts your
current session. Disabling the setting prevents installation of a staged update.

A release without the required signature cannot be installed automatically.
The Settings status allows retry, and manual download remains available. A
protected installation directory may require a manual update. The updater
never elevates. The helper is copied from the running app; downloaded bytes are
not executed as the helper. It checks its parent executable's path and original
digest, then re-verifies the download before replacement. Preparation failure
leaves the original file.

Update requests contact GitHub API, github.com release URLs,
objects.githubusercontent.com and release-assets.githubusercontent.com. They
contain no judge token, cookie or account identifier. The existing release
notice check is separate and remains available when automatic updates are off.

## Maintaining signed releases

The public verification key is `src-tauri/updater.pub`. The private key is held
by the maintainer; hosted signing uses repository secret `DELCC_UPDATER_SIGNING_KEY`. Keep an
independent protected backup; it must never be committed or included in evidence.
Build-evidence dispatch produces provenance by default and signs the executable
when that secret is configured. Without it, the artifacts remain unsigned and
cannot auto-install. This does not add Windows Authenticode
publisher signing.

Publish `delcc.exe.sig` beside the existing executable, ZIP and hash assets.
Sign the exact executable, binding the machine version from package.json:

```powershell
node node_modules/@tauri-apps/cli/tauri.js signer sign --app-version 0.3.63-alpha --private-key-path <private-key-file> delcc.exe
```

The signature's trusted comment binds the binary version. The updater converts
the public tag spelling `v0.3.63a-alpha` to `0.3.63-alpha` for this comparison.
Never reuse a signature with another executable or version. A release asset hash
alone does not replace signature verification. Existing releases lacking the
new asset remain manually installable.
