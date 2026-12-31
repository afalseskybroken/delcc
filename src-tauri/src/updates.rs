//! Opt-in portable updates. Downloads never stop the running app.
use base64::Engine;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

const FEED: &str = "https://api.github.com/repos/afalseskybroken/delcc/releases?per_page=1";
const DOWNLOAD_ROOT: &str = "https://github.com/afalseskybroken/delcc/releases/download/";
const PUBLIC_KEY: &str = include_str!("../updater.pub");
const BINARY_CAP: usize = 64 * 1024 * 1024;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct UpdateStatus {
    enabled: bool,
    supported: bool,
    phase: String,
    version: Option<String>,
}

struct Inner {
    root: Option<PathBuf>,
    enabled: bool,
    revision: u64,
    busy: bool,
    phase: String,
    version: Option<String>,
    pending: Option<PathBuf>,
}

impl Default for Inner {
    fn default() -> Self {
        Self {
            root: None,
            enabled: false,
            revision: 0,
            busy: false,
            phase: "off".into(),
            version: None,
            pending: None,
        }
    }
}

#[derive(Default)]
pub(crate) struct UpdateState(Mutex<Inner>, tokio::sync::Mutex<()>);

#[derive(Deserialize, Serialize)]
struct Config {
    enabled: bool,
}

#[derive(Deserialize, Serialize)]
struct Pending {
    target: PathBuf,
    original_hash: String,
    version: String,
    signature: String,
}

fn digest(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

fn read_local(path: &Path, cap: usize) -> Result<Vec<u8>, String> {
    use std::io::Read;
    let mut bytes = Vec::new();
    std::fs::File::open(path)
        .and_then(|file| file.take(cap as u64 + 1).read_to_end(&mut bytes))
        .map_err(|error| error.to_string())?;
    if bytes.len() > cap {
        return Err("update metadata or executable exceeds its size limit".into());
    }
    Ok(bytes)
}

#[cfg(any(windows, test))]
fn install_verified_file(bytes: &[u8], pending: &Pending, public_key: &str) -> Result<(), String> {
    verify_executable(bytes, &pending.signature, &pending.version, public_key)?;
    let original = read_local(&pending.target, BINARY_CAP)?;
    if digest(&original) != pending.original_hash {
        return Err("update target changed; preserving newer executable".into());
    }
    let temporary = pending
        .target
        .with_extension(format!("delcc-update-{}.tmp", std::process::id()));
    let backup = pending.target.with_extension("previous.exe");
    {
        use std::io::Write;
        let mut file = std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)
            .map_err(|error| error.to_string())?;
        if let Err(error) = file.write_all(bytes).and_then(|_| file.sync_all()) {
            drop(file);
            let _ = std::fs::remove_file(&temporary);
            return Err(error.to_string());
        }
    }
    let result = std::fs::copy(&pending.target, &backup)
        .and_then(|_| std::fs::rename(&temporary, &pending.target));
    if result.is_err() {
        let _ = std::fs::remove_file(&temporary);
    }
    result.map_err(|error| error.to_string())
}

fn verify_executable(
    bytes: &[u8],
    signature: &str,
    version: &str,
    public_key: &str,
) -> Result<(), String> {
    if !bytes.starts_with(b"MZ") || !crate::version_gt(version, env!("CARGO_PKG_VERSION")) {
        return Err("expected a newer Windows executable".into());
    }
    verify(bytes, signature, version, public_key)
}

fn verify(bytes: &[u8], signature: &str, version: &str, public_key: &str) -> Result<(), String> {
    let key = base64::engine::general_purpose::STANDARD
        .decode(public_key.trim())
        .map_err(|_| "update public key is invalid")?;
    let key = String::from_utf8(key).map_err(|_| "update public key is invalid")?;
    let public_key = minisign_verify::PublicKey::from_base64(
        key.lines().nth(1).ok_or("update public key is missing")?,
    )
    .map_err(|_| "update public key is invalid")?;
    let decoded = base64::engine::general_purpose::STANDARD
        .decode(signature.trim())
        .map_err(|_| "update signature is invalid")?;
    let decoded = String::from_utf8(decoded).map_err(|_| "update signature is invalid")?;
    let signature =
        minisign_verify::Signature::decode(&decoded).map_err(|_| "update signature is invalid")?;
    public_key
        .verify(bytes, &signature, false)
        .map_err(|_| "update signature verification failed".to_string())?;
    let normalized = version.strip_prefix('v').unwrap_or(version);
    let normalized = if let Some(core) = normalized.strip_suffix("a-alpha") {
        format!("{core}-alpha")
    } else if let Some(core) = normalized.strip_suffix("b-beta") {
        format!("{core}-beta")
    } else {
        normalized.to_string()
    };
    if !signature
        .trusted_comment()
        .split('\t')
        .any(|part| part.strip_prefix("version:") == Some(&normalized))
    {
        return Err("update signature does not match the release version".into());
    }
    Ok(())
}

fn supported() -> bool {
    cfg!(all(windows, target_arch = "x86_64"))
}

// The GUI has no console after exit. Write before launching the helper so a
// crash, preparation error, timeout or refused replacement survives restart.
const INSTALL_MARKER: &str = "install-incomplete";
const READ_ONLY: &str = "readOnly";

fn startup_phase(root: &Path, enabled: bool) -> &'static str {
    if !enabled {
        return "off";
    }
    match read_local(&root.join(INSTALL_MARKER), 32) {
        Ok(bytes) if bytes == READ_ONLY.as_bytes() => READ_ONLY,
        Ok(_) => "installFailed",
        Err(_) => "idle",
    }
}

fn check_destination(target: &Path) -> std::io::Result<()> {
    use std::{fs, io};
    if fs::metadata(target)?.permissions().readonly() {
        return Err(io::ErrorKind::PermissionDenied.into());
    }
    // Probe the same directory as the atomic replacement; never touch an existing file.
    let probe = target.with_extension(format!("delcc-probe-{}.tmp", std::process::id()));
    drop(
        fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&probe)?,
    );
    fs::remove_file(probe)
}

impl UpdateState {
    pub(crate) fn initialize(&self, root: PathBuf) {
        let enabled = read_local(&root.join("config.json"), 1024)
            .ok()
            .and_then(|bytes| serde_json::from_slice::<Config>(&bytes).ok())
            .is_some_and(|config| config.enabled);
        let mut inner = self.0.lock().unwrap_or_else(|error| error.into_inner());
        if let Ok(entries) = std::fs::read_dir(&root) {
            for entry in entries.flatten() {
                if entry.file_name().to_string_lossy().starts_with("staged-")
                    && entry
                        .file_type()
                        .is_ok_and(|kind| kind.is_dir() && !kind.is_symlink())
                {
                    let _ = std::fs::remove_dir_all(entry.path());
                }
            }
        }
        inner.enabled = enabled && supported();
        inner.phase = startup_phase(&root, inner.enabled).into();
        inner.root = Some(root);
    }

    fn snapshot(&self) -> UpdateStatus {
        let inner = self.0.lock().unwrap_or_else(|error| error.into_inner());
        UpdateStatus {
            enabled: inner.enabled,
            supported: supported(),
            phase: inner.phase.clone(),
            version: inner.version.clone(),
        }
    }

    pub(crate) fn install_on_exit(&self) {
        let inner = self.0.lock().unwrap_or_else(|error| error.into_inner());
        if !inner.enabled {
            return;
        }
        let Some(dir) = inner.pending.as_ref() else {
            return;
        };
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            // The running app supplies the helper. Downloaded bytes stay data
            // until the helper verifies them again after the parent exits.
            let Some(root) = &inner.root else {
                return;
            };
            if std::fs::write(root.join(INSTALL_MARKER), b"installFailed").is_err() {
                return;
            }
            let helper = dir.join("helper.exe");
            let prepared = (|| -> Result<(), String> {
                let source = std::env::current_exe().map_err(|error| error.to_string())?;
                std::fs::copy(source, &helper).map_err(|error| error.to_string())?;
                Ok(())
            })();
            if let Err(error) = prepared {
                eprintln!("delcc: update helper preparation: {error}");
                return;
            }
            let ready = dir.join("helper-ready");
            let _ = std::fs::remove_file(&ready);
            match std::process::Command::new(helper)
                .arg("__delcc-apply-update")
                .arg(std::process::id().to_string())
                .creation_flags(0x08000000)
                .spawn()
            {
                Ok(mut child) => {
                    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(2);
                    while !ready.exists() && std::time::Instant::now() < deadline {
                        if !matches!(child.try_wait(), Ok(None)) {
                            break;
                        }
                        std::thread::sleep(std::time::Duration::from_millis(10));
                    }
                }
                Err(error) => eprintln!("delcc: staged update could not start: {error}"),
            }
        }
        #[cfg(not(windows))]
        let _ = dir;
    }
}

#[tauri::command]
pub(crate) fn app_update_status(state: tauri::State<'_, UpdateState>) -> UpdateStatus {
    state.snapshot()
}

#[tauri::command]
pub(crate) async fn app_update_configure(
    state: tauri::State<'_, UpdateState>,
    enabled: bool,
) -> Result<UpdateStatus, String> {
    if enabled && !supported() {
        return Err("automatic updates currently require Windows x64".into());
    }
    let _change = state
        .1
        .try_lock()
        .map_err(|_| "an update preference change is pending")?;
    let status = state.snapshot();
    if status.enabled == enabled {
        return Ok(status);
    }
    let approved = tauri::async_runtime::spawn_blocking(move || confirm_change(enabled))
        .await
        .map_err(|_| "update approval unavailable")?;
    if !approved {
        return Err("update-change-declined".into());
    }
    {
        let mut inner = state.0.lock().unwrap_or_else(|error| error.into_inner());
        let root = inner.root.as_ref().ok_or("update storage is unavailable")?;
        std::fs::create_dir_all(root).map_err(|error| error.to_string())?;
        let temporary = root.join("config.tmp");
        std::fs::write(
            &temporary,
            serde_json::to_vec(&Config { enabled }).map_err(|error| error.to_string())?,
        )
        .map_err(|error| error.to_string())?;
        std::fs::rename(temporary, root.join("config.json")).map_err(|error| error.to_string())?;
        let _ = std::fs::remove_file(root.join(INSTALL_MARKER));
        inner.enabled = enabled;
        inner.revision += 1;
        if !enabled {
            if let Some(dir) = inner.pending.take() {
                let _ = std::fs::remove_dir_all(dir);
            }
            inner.version = None;
        }
        inner.phase = if enabled {
            if inner.pending.is_some() {
                "ready"
            } else {
                "idle"
            }
        } else {
            "off"
        }
        .into();
    }
    Ok(state.snapshot())
}

#[cfg(all(windows, not(test)))]
fn confirm_change(enabled: bool) -> bool {
    let question = if enabled {
        "Enable automatic updates? delcc will download signed updates from GitHub and replace this portable app when you close it."
    } else {
        "Disable automatic updates? Any update waiting to install will be discarded."
    };
    crate::cph::confirm_dialog(
        "delcc — automatic updates",
        &format!("{question}\r\n\r\nOnly approve if you just changed this in Settings."),
    )
}

#[cfg(any(not(windows), test))]
fn confirm_change(_: bool) -> bool {
    false
}

fn update_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .https_only(true)
        .no_proxy()
        .user_agent(concat!("delcc/", env!("CARGO_PKG_VERSION")))
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            let allowed = matches!(
                attempt.url().host_str(),
                Some(
                    "github.com"
                        | "api.github.com"
                        | "objects.githubusercontent.com"
                        | "release-assets.githubusercontent.com"
                )
            );
            if attempt.previous().len() > 4 || attempt.url().scheme() != "https" || !allowed {
                attempt.error("update redirect refused")
            } else {
                attempt.follow()
            }
        }))
        .build()
        .map_err(|error| error.to_string())
}

async fn download(client: &reqwest::Client, url: &str, cap: usize) -> Result<Vec<u8>, String> {
    let response = client
        .get(url)
        .header("Accept", "application/vnd.github+json")
        .timeout(std::time::Duration::from_secs(90))
        .send()
        .await
        .map_err(|error| error.to_string())?;
    if !response.status().is_success() {
        return Err(format!("update download returned {}", response.status()));
    }
    crate::read_capped_body(response, cap).await
}

fn release_assets(release: &serde_json::Value) -> Result<Option<(String, String, String)>, String> {
    if release.get("draft").and_then(|value| value.as_bool()) == Some(true) {
        return Ok(None);
    }
    let version = release
        .get("tag_name")
        .and_then(|value| value.as_str())
        .ok_or("release version is missing")?;
    if !version
        .bytes()
        .all(|byte| byte.is_ascii_alphanumeric() || b".-_".contains(&byte))
        || version.len() > 80
    {
        return Err("invalid release version".into());
    }
    if !crate::version_gt(version, env!("CARGO_PKG_VERSION")) {
        return Ok(None);
    }
    let assets = release
        .get("assets")
        .and_then(|value| value.as_array())
        .ok_or("release assets are missing")?;
    let asset = |name: &str| -> Result<String, String> {
        let matching: Vec<_> = assets
            .iter()
            .filter(|asset| asset.get("name").and_then(|value| value.as_str()) == Some(name))
            .collect();
        if matching.len() != 1 {
            return Err("release is missing its signed portable update".into());
        }
        let expected = format!("{DOWNLOAD_ROOT}{version}/{name}");
        if matching[0]
            .get("browser_download_url")
            .and_then(|value| value.as_str())
            != Some(&expected)
        {
            return Err("release download URL is invalid".into());
        }
        Ok(expected)
    };
    Ok(Some((
        version.to_string(),
        asset("delcc.exe")?,
        asset("delcc.exe.sig")?,
    )))
}

async fn prepare_update(root: &Path) -> Result<Option<(String, PathBuf)>, String> {
    let client = update_client()?;
    let feed = download(&client, FEED, 1024 * 1024).await?;
    let releases: Vec<serde_json::Value> =
        serde_json::from_slice(&feed).map_err(|error| error.to_string())?;
    let release = releases.first().ok_or("release feed is empty")?;
    let Some((version, binary_url, signature_url)) = release_assets(release)? else {
        return Ok(None);
    };
    let target = std::env::current_exe()
        .and_then(|path| path.canonicalize())
        .map_err(|error| error.to_string())?;
    if check_destination(&target).is_err() {
        return Err(READ_ONLY.into());
    }
    let signature = String::from_utf8(download(&client, &signature_url, 16 * 1024).await?)
        .map_err(|error| error.to_string())?;
    let binary = download(&client, &binary_url, BINARY_CAP).await?;
    verify_executable(&binary, &signature, &version, PUBLIC_KEY)?;
    let pending = Pending {
        original_hash: digest(&read_local(&target, BINARY_CAP)?),
        target,
        version: version.clone(),
        signature,
    };
    let dir = root.join(format!(
        "staged-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_err(|error| error.to_string())?
            .as_nanos()
    ));
    std::fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    let stage = || -> Result<(), String> {
        std::fs::write(dir.join("next.exe"), binary).map_err(|error| error.to_string())?;
        std::fs::write(
            dir.join("pending.json"),
            serde_json::to_vec(&pending).map_err(|error| error.to_string())?,
        )
        .map_err(|error| error.to_string())
    };
    if let Err(error) = stage() {
        let _ = std::fs::remove_dir_all(&dir);
        return Err(error);
    }
    Ok(Some((version, dir)))
}

#[tauri::command]
pub(crate) async fn app_update_check(
    state: tauri::State<'_, UpdateState>,
) -> Result<UpdateStatus, String> {
    let (root, revision) = {
        let mut inner = state.0.lock().unwrap_or_else(|error| error.into_inner());
        if !inner.enabled || inner.busy || inner.pending.is_some() {
            drop(inner);
            return Ok(state.snapshot());
        }
        let root = inner.root.clone().ok_or("update storage is unavailable")?;
        inner.busy = true;
        inner.phase = "checking".into();
        (root, inner.revision)
    };
    let result = tokio::time::timeout(std::time::Duration::from_secs(120), prepare_update(&root))
        .await
        .map_err(|_| "update check timed out".to_string())
        .and_then(|result| result);
    {
        let mut inner = state.0.lock().unwrap_or_else(|error| error.into_inner());
        inner.busy = false;
        if inner.revision == revision && inner.enabled {
            if result.is_ok() {
                let _ = std::fs::remove_file(root.join(INSTALL_MARKER));
            }
            match result {
                Ok(Some((version, dir))) => {
                    inner.pending = Some(dir);
                    inner.version = Some(version);
                    inner.phase = "ready".into();
                }
                Ok(None) => inner.phase = "current".into(),
                Err(ref error) if error == READ_ONLY => {
                    let _ = std::fs::write(root.join(INSTALL_MARKER), READ_ONLY);
                    inner.phase = READ_ONLY.into();
                }
                Err(ref error) => {
                    inner.phase = "error".into();
                    eprintln!("delcc: automatic update: {error}");
                }
            }
        } else if let Ok(Some((_, dir))) = result {
            let _ = std::fs::remove_dir_all(dir);
        }
    }
    Ok(state.snapshot())
}

#[cfg(windows)]
pub(crate) fn apply_from_helper(parent_pid: u32) -> Result<(), String> {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, WaitForSingleObject,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };
    let source = std::env::current_exe().map_err(|error| error.to_string())?;
    let dir = source.parent().ok_or("update directory missing")?;
    let pending: Pending =
        serde_json::from_slice(&read_local(&dir.join("pending.json"), 32 * 1024)?)
            .map_err(|error| error.to_string())?;
    let process = unsafe {
        OpenProcess(
            PROCESS_QUERY_LIMITED_INFORMATION | 0x00100000,
            0,
            parent_pid,
        )
    };
    if process.is_null() {
        return Err("update parent is unavailable".into());
    }
    let result = (|| {
        let mut path = vec![0u16; 32768];
        let mut size = path.len() as u32;
        if unsafe { QueryFullProcessImageNameW(process, 0, path.as_mut_ptr(), &mut size) } == 0 {
            return Err("update parent identity unavailable".into());
        }
        let parent = PathBuf::from(String::from_utf16_lossy(&path[..size as usize]))
            .canonicalize()
            .map_err(|error| error.to_string())?;
        if parent
            != pending
                .target
                .canonicalize()
                .map_err(|error| error.to_string())?
        {
            return Err("update target does not match parent".into());
        }
        std::fs::write(dir.join("helper-ready"), b"ready").map_err(|error| error.to_string())?;
        if unsafe { WaitForSingleObject(process, 30_000) } != 0 {
            return Err("update parent did not exit".into());
        }
        let bytes = read_local(&dir.join("next.exe"), BINARY_CAP)?;
        install_verified_file(&bytes, &pending, PUBLIC_KEY)?;
        if let Some(root) = dir.parent() {
            let _ = std::fs::remove_file(root.join(INSTALL_MARKER));
        }
        Ok(())
    })();
    unsafe {
        CloseHandle(process);
    }
    result
}

#[cfg(test)]
#[path = "update_tests.rs"]
mod tests;
