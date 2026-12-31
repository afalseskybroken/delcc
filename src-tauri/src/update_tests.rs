use super::*;
const TEST_KEY: &str = include_str!("../../tests/fixtures/updater-test.pub");

#[test]
fn update_requires_opt_in_and_starts_disabled() {
    let status = UpdateState::default().snapshot();
    assert!(!status.enabled);
    assert_eq!(status.phase, "off");
}

#[test]
fn unsigned_or_misdirected_assets_are_refused() {
    let mut release = serde_json::json!({ "tag_name": "v9.0.0a-alpha", "assets": [] });
    assert!(release_assets(&release).is_err());
    release["assets"] = serde_json::json!([
        {"name": "delcc.exe", "browser_download_url": "https://evil.invalid/delcc.exe"},
        {"name": "delcc.exe.sig", "browser_download_url": "https://github.com/afalseskybroken/delcc/releases/download/v9.0.0a-alpha/delcc.exe.sig"}
    ]);
    assert!(release_assets(&release).is_err());
    release["tag_name"] = serde_json::json!("../v9.0.0");
    assert!(release_assets(&release).is_err());
}

#[test]
fn invalid_signatures_never_verify() {
    assert!(verify(
        b"not an executable",
        "not a signature",
        "v9.0.0a-alpha",
        PUBLIC_KEY
    )
    .is_err());
}

#[test]
fn signed_fixture_verifies_and_binds_both_content_and_version() {
    let data = include_bytes!("../../tests/fixtures/updater-message.txt");
    let signature = include_str!("../../tests/fixtures/updater-message.txt.sig");
    assert!(verify(data, signature, "v9.0.0", TEST_KEY).is_ok());
    assert!(verify(data, signature, "v9.0.0", PUBLIC_KEY).is_err());
    assert!(verify(b"changed", signature, "v9.0.0", TEST_KEY).is_err());
    assert!(verify(data, signature, "v9.0.1", TEST_KEY).is_err());
}

#[test]
fn installation_preserves_original_on_rejection_and_keeps_rollback() {
    let dir = std::env::temp_dir().join(format!("delcc-update-test-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let target = dir.join("installed.exe");
    std::fs::write(&target, b"old executable").unwrap();
    let mut pending = Pending {
        target: target.clone(),
        original_hash: digest(b"old executable"),
        version: "v9.0.0".into(),
        signature: include_str!("../../tests/fixtures/updater-message.txt.sig").into(),
    };
    assert!(install_verified_file(b"tampered", &pending, TEST_KEY).is_err());
    assert_eq!(std::fs::read(&target).unwrap(), b"old executable");
    let bytes = include_bytes!("../../tests/fixtures/updater-message.txt");
    pending.original_hash = "changed".into();
    assert!(install_verified_file(bytes, &pending, TEST_KEY).is_err());
    assert_eq!(std::fs::read(&target).unwrap(), b"old executable");
    pending.original_hash = digest(b"old executable");
    install_verified_file(bytes, &pending, TEST_KEY).unwrap();
    assert_eq!(std::fs::read(&target).unwrap(), bytes);
    assert_eq!(
        std::fs::read(target.with_extension("previous.exe")).unwrap(),
        b"old executable"
    );
    std::fs::remove_dir_all(dir).unwrap();
}
#[test]
fn failed_exit_survives_restart_and_read_only_target_refuses_staging() {
    let root = std::env::temp_dir().join(format!("delcc-update-status-{}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    let marker = root.join(INSTALL_MARKER);
    std::fs::write(&marker, b"installFailed").unwrap();
    assert_eq!(startup_phase(&root, true), "installFailed");
    assert_eq!(startup_phase(&root, false), "off");
    std::fs::write(&marker, READ_ONLY).unwrap();
    assert_eq!(startup_phase(&root, true), READ_ONLY);
    std::fs::remove_file(marker).unwrap();
    assert_eq!(startup_phase(&root, true), "idle");
    let target = root.join("installed.exe");
    std::fs::write(&target, b"original").unwrap();
    check_destination(&target).unwrap();
    let original = std::fs::metadata(&target).unwrap().permissions();
    let mut locked = original.clone();
    locked.set_readonly(true);
    std::fs::set_permissions(&target, locked).unwrap();
    assert!(check_destination(&target).is_err());
    std::fs::set_permissions(&target, original).unwrap();
    assert_eq!(std::fs::read(&target).unwrap(), b"original");
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn no_dialog_cannot_authorize_a_preference_change() {
    assert!(!confirm_change(true));
    assert!(!confirm_change(false));
}

#[test]
#[ignore = "provide the exact release candidate and its detached signature"]
fn verify_portable_release_candidate() {
    let path = PathBuf::from(std::env::var_os("DELCC_VERIFY_EXE").unwrap());
    let bytes = read_local(&path, BINARY_CAP).unwrap();
    let signature = std::fs::read_to_string(path.with_extension("exe.sig")).unwrap();
    verify(&bytes, &signature, env!("CARGO_PKG_VERSION"), PUBLIC_KEY).unwrap();
    assert!(bytes.starts_with(b"MZ"));
}
