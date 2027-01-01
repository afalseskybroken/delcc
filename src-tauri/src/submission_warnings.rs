// Metadata-only submission warnings. The credential and exact-source stores
// retain their DPAPI requirement; only this strict schema has a portable backend.
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::collections::HashSet;

const MAX_BYTES: usize = 64 * 1024;
const MAX_ATTEMPTS: usize = 32;
const PREFIX: &str = "submission-warning-";

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct WarningStore {
    version: u8,
    attempts: Vec<Warning>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Warning {
    id: String,
    owner: String,
    scope: String,
    problem_code: String,
    created_at: u64,
}

fn valid_name(name: &str) -> Result<(), String> {
    let Some(digest) = name.strip_prefix(PREFIX) else {
        return Err("invalid submission warning name".into());
    };
    if digest.len() != 43
        || !digest
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
    {
        return Err("invalid submission warning name".into());
    }
    let decoded = URL_SAFE_NO_PAD
        .decode(digest)
        .map_err(|_| "invalid submission warning name".to_string())?;
    if decoded.len() != 32 || URL_SAFE_NO_PAD.encode(decoded) != digest {
        return Err("invalid submission warning name".into());
    }
    Ok(())
}
fn valid_text(value: &str, max: usize) -> bool {
    !value.is_empty()
        && value.encode_utf16().count() <= max
        && !value.chars().any(|c| c <= '\u{1f}' || c == '\u{7f}')
}
fn valid_uuid(id: &str) -> bool {
    let bytes = id.as_bytes();
    bytes.len() == 36
        && bytes.iter().enumerate().all(|(i, b)| {
            if [8, 13, 18, 23].contains(&i) {
                *b == b'-'
            } else {
                b.is_ascii_digit() || (b'a'..=b'f').contains(b)
            }
        })
        && bytes[14] == b'4'
        && matches!(bytes[19], b'8' | b'9' | b'a' | b'b')
}
fn validate(name: &str, raw: &str) -> Result<(), String> {
    valid_name(name)?;
    if raw.len() > MAX_BYTES {
        return Err("submission warning exceeds its size bound".into());
    }
    let store: WarningStore = serde_json::from_str(raw)
        .map_err(|_| "invalid submission warning data; no record changed".to_string())?;
    if store.version != 1 || store.attempts.len() > MAX_ATTEMPTS {
        return Err("invalid submission warning data; no record changed".into());
    }
    let mut ids = HashSet::new();
    let mut scopes = HashSet::new();
    for attempt in store.attempts {
        // Owners are normalized by the frontend. The digest is checked here too,
        // so the portable command cannot become an arbitrary plaintext KV store.
        let expected = format!(
            "{PREFIX}{}",
            URL_SAFE_NO_PAD.encode(Sha256::digest(
                format!("delcc-submission-uncertainty-v1:{}", attempt.owner).as_bytes()
            ))
        );
        if !valid_uuid(&attempt.id)
            || !valid_text(&attempt.owner, 200)
            || attempt.owner.trim() != attempt.owner
            || !valid_text(&attempt.scope, 220)
            || !(attempt.scope == "public"
                || attempt
                    .scope
                    .strip_prefix("homework:")
                    .is_some_and(|x| !x.is_empty()))
            || !valid_text(&attempt.problem_code, 200)
            || attempt.created_at == 0
            || attempt.created_at > 9_007_199_254_740_991
            || expected != name
            || !ids.insert(attempt.id)
            || !scopes.insert((attempt.scope, attempt.problem_code))
        {
            return Err("invalid submission warning data; no record changed".into());
        }
    }
    Ok(())
}
fn empty_store(raw: &str) -> bool {
    serde_json::from_str::<WarningStore>(raw).is_ok_and(|store| store.attempts.is_empty())
}

#[cfg(all(windows, feature = "secure-store"))]
async fn check_portable_alternate(app: &tauri::AppHandle, name: &str) -> Result<(), String> {
    use tauri::Manager;
    let app = app.clone();
    let name = name.to_owned();
    tauri::async_runtime::spawn_blocking(move || {
        use std::io::Read;
        use std::os::windows::fs::MetadataExt;
        let path = app.path().app_data_dir().map_err(|e| format!("submission warning app data: {e}"))?
            .join("submission-warnings").join(format!("{name}.json"));
        let metadata = match std::fs::symlink_metadata(&path) {
            Ok(metadata) => metadata,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
            Err(e) => return Err(format!("submission warning alternate check: {e}")),
        };
        if !metadata.is_file() || metadata.file_attributes() & 0x400 != 0 || metadata.len() > MAX_BYTES as u64 { return Err("invalid alternate submission warning file".into()); }
        let mut raw = String::new();
        std::fs::File::open(path).and_then(|file| file.take(MAX_BYTES as u64 + 1).read_to_string(&mut raw)).map_err(|e| format!("submission warning alternate read: {e}"))?;
        validate(&name, &raw)?;
        if empty_store(&raw) { Ok(()) } else { Err("a portable submission warning exists; reconcile it using the build that created it before switching storage variants".into()) }
    }).await.map_err(|e| format!("join: {e}"))?
}

#[cfg(any(test, not(all(windows, feature = "secure-store"))))]
mod portable {
    use super::*;
    use std::fs;
    use std::io::{Read, Write};
    use std::path::{Path, PathBuf};
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::sync::{Mutex, OnceLock};
    #[cfg(not(all(windows, feature = "secure-store")))]
    use tauri::Manager;
    fn store_lock() -> &'static Mutex<()> {
        static LOCK: OnceLock<Mutex<()>> = OnceLock::new();
        LOCK.get_or_init(|| Mutex::new(()))
    }
    fn regular_path(path: &Path, directory: bool) -> Result<(), String> {
        match fs::symlink_metadata(path) {
            Ok(meta) => {
                #[cfg(windows)]
                {
                    use std::os::windows::fs::MetadataExt;
                    if meta.file_attributes() & 0x400 != 0 {
                        return Err("submission warning reparse path refused".into());
                    }
                }
                if meta.file_type().is_symlink()
                    || (directory && !meta.is_dir())
                    || (!directory && !meta.is_file())
                {
                    return Err("invalid submission warning path".into());
                }
                Ok(())
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(format!("submission warning path: {e}")),
        }
    }

    #[cfg(windows)]
    fn private_windows(path: &Path, create_directory: bool) -> Result<(), String> {
        use std::os::windows::ffi::OsStrExt;
        use windows_sys::Win32::Foundation::{GetLastError, LocalFree, ERROR_ALREADY_EXISTS};
        use windows_sys::Win32::Security::Authorization::{
            ConvertStringSecurityDescriptorToSecurityDescriptorW, SDDL_REVISION_1,
        };
        use windows_sys::Win32::Security::{
            SetFileSecurityW, DACL_SECURITY_INFORMATION, PROTECTED_DACL_SECURITY_INFORMATION,
            SECURITY_ATTRIBUTES,
        };
        use windows_sys::Win32::Storage::FileSystem::CreateDirectoryW;
        // Protected ACL: object owner and SYSTEM only; children inherit the same ACL.
        let sddl: Vec<u16> = "D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;OW)"
            .encode_utf16()
            .chain(Some(0))
            .collect();
        let path: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
        let mut descriptor = std::ptr::null_mut();
        unsafe {
            if ConvertStringSecurityDescriptorToSecurityDescriptorW(
                sddl.as_ptr(),
                SDDL_REVISION_1,
                &mut descriptor,
                std::ptr::null_mut(),
            ) == 0
            {
                return Err(format!(
                    "submission warning ACL: {}",
                    std::io::Error::last_os_error()
                ));
            }
            let result = if create_directory {
                let attributes = SECURITY_ATTRIBUTES {
                    nLength: std::mem::size_of::<SECURITY_ATTRIBUTES>() as u32,
                    lpSecurityDescriptor: descriptor,
                    bInheritHandle: 0,
                };
                if CreateDirectoryW(path.as_ptr(), &attributes) != 0
                    || GetLastError() == ERROR_ALREADY_EXISTS
                {
                    Ok(())
                } else {
                    Err(format!(
                        "submission warning directory: {}",
                        std::io::Error::last_os_error()
                    ))
                }
            } else {
                Ok(())
            };
            let result = result.and_then(|_| {
                if SetFileSecurityW(
                    path.as_ptr(),
                    DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION,
                    descriptor,
                ) != 0
                {
                    Ok(())
                } else {
                    Err(format!(
                        "submission warning ACL: {}",
                        std::io::Error::last_os_error()
                    ))
                }
            });
            LocalFree(descriptor);
            result
        }
    }
    pub(super) fn private_directory(path: &Path) -> Result<(), String> {
        regular_path(path, true)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::{DirBuilderExt, PermissionsExt};
            match fs::DirBuilder::new().mode(0o700).create(path) {
                Ok(()) => {}
                Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {}
                Err(e) => return Err(format!("submission warning directory: {e}")),
            }
            regular_path(path, true)?;
            fs::set_permissions(path, fs::Permissions::from_mode(0o700))
                .map_err(|e| format!("submission warning permissions: {e}"))?;
        }
        #[cfg(windows)]
        private_windows(path, true)?;
        #[cfg(not(any(unix, windows)))]
        return Err("submission warning storage is unsupported on this platform".into());
        regular_path(path, true)
    }
    pub(super) fn read_at(path: &Path, name: &str) -> Result<Option<String>, String> {
        regular_path(path, false)?;
        let file = match fs::File::open(path) {
            Ok(file) => file,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(e) => return Err(format!("submission warning read: {e}")),
        };
        if file
            .metadata()
            .map_err(|e| format!("submission warning read: {e}"))?
            .len()
            > MAX_BYTES as u64
        {
            return Err("submission warning exceeds its size bound".into());
        }
        let mut bytes = Vec::new();
        file.take(MAX_BYTES as u64 + 1)
            .read_to_end(&mut bytes)
            .map_err(|e| format!("submission warning read: {e}"))?;
        let raw = String::from_utf8(bytes)
            .map_err(|_| "invalid submission warning encoding".to_string())?;
        validate(name, &raw)?;
        Ok(Some(raw))
    }
    #[cfg(windows)]
    fn replace(from: &Path, to: &Path) -> std::io::Result<()> {
        use std::os::windows::ffi::OsStrExt;
        use windows_sys::Win32::Storage::FileSystem::{
            MoveFileExW, MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH,
        };
        let from: Vec<u16> = from.as_os_str().encode_wide().chain(Some(0)).collect();
        let to: Vec<u16> = to.as_os_str().encode_wide().chain(Some(0)).collect();
        if unsafe {
            MoveFileExW(
                from.as_ptr(),
                to.as_ptr(),
                MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
            )
        } == 0
        {
            Err(std::io::Error::last_os_error())
        } else {
            Ok(())
        }
    }
    #[cfg(not(windows))]
    fn replace(from: &Path, to: &Path) -> std::io::Result<()> {
        fs::rename(from, to)
    }
    struct Pending(PathBuf);
    impl Drop for Pending {
        fn drop(&mut self) {
            let _ = fs::remove_file(&self.0);
        }
    }
    pub(super) fn publish_at(
        path: &Path,
        name: &str,
        raw: &str,
        before_publish: impl FnOnce() -> std::io::Result<()>,
    ) -> Result<(), String> {
        validate(name, raw)?;
        let _lock = store_lock().lock().unwrap_or_else(|e| e.into_inner());
        // A direct IPC write cannot overwrite a malformed existing warning either.
        read_at(path, name)?;
        if empty_store(raw) {
            before_publish().map_err(|e| format!("submission warning publication: {e}"))?;
            match fs::remove_file(path) {
                Ok(()) => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
                Err(e) => return Err(format!("submission warning delete: {e}")),
            }
            #[cfg(unix)]
            fs::File::open(path.parent().ok_or("submission warning parent missing")?)
                .and_then(|dir| dir.sync_all())
                .map_err(|e| format!("submission warning directory sync: {e}"))?;
            return Ok(());
        }
        static NEXT: AtomicU64 = AtomicU64::new(1);
        let pending = Pending(path.with_extension(format!(
            "tmp-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        )));
        let mut options = fs::OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let mut file = options
            .open(&pending.0)
            .map_err(|e| format!("submission warning temporary write: {e}"))?;
        file.write_all(raw.as_bytes())
            .and_then(|_| file.sync_all())
            .map_err(|e| format!("submission warning temporary write: {e}"))?;
        drop(file);
        #[cfg(windows)]
        private_windows(&pending.0, false)?;
        before_publish().map_err(|e| format!("submission warning publication: {e}"))?;
        regular_path(path, false)?;
        replace(&pending.0, path).map_err(|e| format!("submission warning publication: {e}"))?;
        #[cfg(unix)]
        fs::File::open(path.parent().ok_or("submission warning parent missing")?)
            .and_then(|dir| dir.sync_all())
            .map_err(|e| format!("submission warning directory sync: {e}"))?;
        Ok(())
    }
    #[cfg(not(all(windows, feature = "secure-store")))]
    pub(super) fn metadata_path(app: &tauri::AppHandle, name: &str) -> Result<PathBuf, String> {
        valid_name(name)?;
        let root = app
            .path()
            .app_data_dir()
            .map_err(|e| format!("submission warning app data: {e}"))?;
        fs::create_dir_all(&root).map_err(|e| format!("submission warning app data: {e}"))?;
        regular_path(&root, true)?;
        // A feature-toggle build must not hide an existing protected warning it
        // cannot decrypt. Re-enable secure-store to reconcile that exact record.
        #[cfg(windows)]
        match fs::symlink_metadata(root.join("secure").join(format!("{name}.bin"))) {
            Ok(_) => return Err(
                "an existing protected submission warning requires a secure-store enabled build"
                    .into(),
            ),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(format!("submission warning protected-record check: {e}")),
        }
        let dir = root.join("submission-warnings");
        private_directory(&dir)?;
        Ok(dir.join(format!("{name}.json")))
    }
}

#[tauri::command]
pub async fn submission_warning_get(
    app: tauri::AppHandle,
    name: String,
) -> Result<Option<String>, String> {
    valid_name(&name)?;
    #[cfg(all(windows, feature = "secure-store"))]
    {
        // Switching feature variants must not make an unresolved portable
        // record disappear behind an empty DPAPI partition. Keep an explicit
        // recovery error rather than inventing a lossy automatic migration.
        check_portable_alternate(&app, &name).await?;
        let raw = crate::secure::secure_get(app, name.clone()).await?;
        if let Some(value) = &raw {
            validate(&name, value)?;
        }
        Ok(raw)
    }
    #[cfg(not(all(windows, feature = "secure-store")))]
    {
        tauri::async_runtime::spawn_blocking(move || {
            portable::read_at(&portable::metadata_path(&app, &name)?, &name)
        })
        .await
        .map_err(|e| format!("join: {e}"))?
    }
}
#[tauri::command]
pub async fn submission_warning_put(
    app: tauri::AppHandle,
    name: String,
    plaintext: String,
) -> Result<(), String> {
    validate(&name, &plaintext)?;
    #[cfg(all(windows, feature = "secure-store"))]
    {
        check_portable_alternate(&app, &name).await?;
        if let Some(existing) = crate::secure::secure_get(app.clone(), name.clone()).await? {
            validate(&name, &existing)?;
        }
        if empty_store(&plaintext) {
            crate::secure::secure_del(app, name).await
        } else {
            crate::secure::secure_put(app, name, plaintext).await
        }
    }
    #[cfg(not(all(windows, feature = "secure-store")))]
    {
        tauri::async_runtime::spawn_blocking(move || {
            portable::publish_at(
                &portable::metadata_path(&app, &name)?,
                &name,
                &plaintext,
                || Ok(()),
            )
        })
        .await
        .map_err(|e| format!("join: {e}"))?
    }
}

#[cfg(test)]
mod tests {
    use super::portable::{private_directory, publish_at, read_at};
    use super::*;
    use std::fs;
    fn name() -> String {
        format!(
            "{PREFIX}{}",
            URL_SAFE_NO_PAD.encode(Sha256::digest(b"delcc-submission-uncertainty-v1:alice"))
        )
    }
    fn raw() -> String {
        r#"{"version":1,"attempts":[{"id":"00000000-0000-4000-8000-000000000001","owner":"alice","scope":"public","problemCode":"A","createdAt":1}]}"#.into()
    }
    #[test]
    fn warning_schema_and_namespace_are_metadata_only() {
        assert!(validate(&name(), &raw()).is_ok());
        assert!(!empty_store(&raw()));
        let cleared = r#"{"version":1,"attempts":[]}"#;
        assert!(validate(&name(), cleared).is_ok());
        assert!(empty_store(cleared));
        for field in ["source", "token", "language"] {
            let bad = raw().replace(
                "\"createdAt\":1",
                &format!("\"createdAt\":1,\"{field}\":\"secret\""),
            );
            assert!(validate(&name(), &bad).is_err());
        }
        assert!(validate(&name(), &raw().replace("alice", "bob")).is_err());
        assert!(validate("../auth", &raw()).is_err());
        assert!(validate(&name(), &"x".repeat(MAX_BYTES + 1)).is_err());
        assert!(validate(&name(), &raw().replace("createdAt\":1", "createdAt\":0")).is_err());
    }
    #[test]
    fn portable_warning_roundtrip_failure_and_corruption_preserve_bytes() {
        let dir = std::env::temp_dir().join(format!("delcc-warning-test-{}", std::process::id()));
        private_directory(&dir).unwrap();
        let path = dir.join(format!("{}.json", name()));
        assert_eq!(read_at(&path, &name()).unwrap(), None);
        publish_at(&path, &name(), &raw(), || Ok(())).unwrap();
        assert_eq!(read_at(&path, &name()).unwrap(), Some(raw()));
        let next = raw().replace("createdAt\":1", "createdAt\":2");
        assert!(
            publish_at(&path, &name(), &next, || Err(std::io::Error::other(
                "injected publication failure"
            )))
            .is_err()
        );
        assert_eq!(fs::read_to_string(&path).unwrap(), raw());
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 1);
        publish_at(&path, &name(), &next, || Ok(())).unwrap();
        assert_eq!(read_at(&path, &name()).unwrap(), Some(next));
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(
                fs::metadata(&dir).unwrap().permissions().mode() & 0o777,
                0o700
            );
            assert_eq!(
                fs::metadata(&path).unwrap().permissions().mode() & 0o777,
                0o600
            );
        }
        let cleared = r#"{"version":1,"attempts":[]}"#;
        assert!(
            publish_at(&path, &name(), cleared, || Err(std::io::Error::other(
                "injected deletion failure"
            )))
            .is_err()
        );
        assert!(read_at(&path, &name()).unwrap().is_some());
        publish_at(&path, &name(), cleared, || Ok(())).unwrap();
        assert_eq!(
            read_at(&path, &name()).unwrap(),
            None,
            "reconciled warnings leave no alternate-store lock"
        );
        fs::write(&path, b"corrupt").unwrap();
        assert!(read_at(&path, &name()).is_err());
        assert!(publish_at(&path, &name(), &raw(), || Ok(())).is_err());
        assert_eq!(fs::read(&path).unwrap(), b"corrupt");
        fs::remove_file(path).unwrap();
        fs::remove_dir(dir).unwrap();
    }
}
