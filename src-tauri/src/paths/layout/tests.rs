use super::*;
use crate::platform::windows::storage_owner::write_fixture;

#[test]
fn upgrade_preserves_both_generations_and_reopens_only_local_state() {
    let temp = tempfile::tempdir().unwrap();
    let root = temp.path().join("Local");
    let previous = temp.path().join("KesVioData");
    let data = previous.join("data");
    fs::create_dir_all(&data).unwrap();
    for &name in DOCUMENTS {
        let text = match name {
            "apps-cache.json" => r#"{"schemaVersion":12,"generation":2,"apps":[]}"#,
            "apps-cache.json.bak" => r#"{"schemaVersion":11,"generation":1,"apps":[]}"#,
            "scan-settings.json" => r#"{"autoScanFixedDrives":false,"unknown":7}"#,
            "window-state.json" => r#"{"version":1,"hideToTray":false}"#,
            _ => {
                r#"{"version":1,"binding":{"ctrl":false,"alt":false,"win":true,"shift":true,"key":"KeyQ"}}"#
            }
        };
        write_fixture(data.join(name), text).unwrap();
    }
    fs::create_dir(data.join("icons")).unwrap();
    let icon = format!("icons/{}-{}.png", "a".repeat(64), "b".repeat(64));
    write_fixture(data.join(&icon), b"icon").unwrap();
    fs::write(data.join("icons/other.png"), b"unrelated").unwrap();
    let lease = prepare(&root, &previous, temp.path(), true, true).unwrap();
    assert_eq!(fs::read(root.join("data").join(&icon)).unwrap(), b"icon");
    assert!(!root.join("data/icons/other.png").exists());
    assert!(prepare(&root, &previous, temp.path(), true, true).is_err());
    for name in DOCUMENTS {
        assert_eq!(
            fs::read(data.join(name)).unwrap(),
            fs::read(root.join("data").join(name)).unwrap()
        );
    }
    fs::write(root.join("data/scan-settings.json"), "edited").unwrap();
    drop(lease);
    let _lease = prepare(&root, &previous, temp.path(), true, true).unwrap();
    assert_eq!(
        fs::read(root.join("data/scan-settings.json")).unwrap(),
        b"edited"
    );
    assert_eq!(
        fs::read(data.join("scan-settings.json")).unwrap(),
        br#"{"autoScanFixedDrives":false,"unknown":7}"#
    );
}

#[test]
fn clean_install_does_not_create_legacy_or_touch_webview() {
    let temp = tempfile::tempdir().unwrap();
    let root = temp.path().join("Local");
    let old = temp.path().join("Old");
    fs::create_dir_all(root.join("EBWebView")).unwrap();
    let sentinel = root.join("EBWebView/keep");
    fs::write(&sentinel, "not cache").unwrap();
    drop(prepare(&root, &old, &old, false, false).unwrap());
    assert!(root.join("data/layout.json").exists());
    assert!(!old.exists());
    assert_eq!(fs::read(sentinel).unwrap(), b"not cache");
}

#[test]
fn incomplete_or_newer_layout_never_overwrites_files() {
    let temp = tempfile::tempdir().unwrap();
    let root = temp.path();
    fs::create_dir(root.join("data")).unwrap();
    let sentinel = root.join("data/apps-cache.json");
    fs::write(&sentinel, "existing").unwrap();
    assert!(prepare(root, root, root, true, true).is_err());
    fs::write(
        root.join("data/layout.json"),
        r#"{"version":2,"beside":{},"roaming":{}}"#,
    )
    .unwrap();
    assert!(prepare(root, root, root, true, true).is_err());
    assert_eq!(fs::read(sentinel).unwrap(), b"existing");
}

#[test]
fn broken_source_never_publishes_and_retry_uses_the_backup() {
    let temp = tempfile::tempdir().unwrap();
    let root = temp.path().join("Local");
    let legacy = temp.path().join("KesVioData");
    let data = legacy.join("data");
    fs::create_dir_all(&data).unwrap();
    write_fixture(data.join("apps-cache.json"), "bad").unwrap();
    assert!(prepare(&root, &legacy, temp.path(), true, true).is_err());
    assert!(!root.join("data").exists());
    write_fixture(
        data.join("apps-cache.json.bak"),
        r#"{"schemaVersion":12,"generation":1,"apps":[]}"#,
    )
    .unwrap();
    write_fixture(data.join("window-state.json"), r#"{"version":999}"#).unwrap();
    assert!(prepare(&root, &legacy, temp.path(), true, true).is_err());
    assert!(!root.join("data").exists());
    fs::write(data.join("window-state.json"), r#"{"version":1}"#).unwrap();
    drop(prepare(&root, &legacy, temp.path(), true, true).unwrap());
    assert_eq!(
        crate::catalog::cache::read_document(&root.join("data"))
            .unwrap()
            .generation,
        1
    );
    assert_eq!(fs::read(data.join("apps-cache.json")).unwrap(), b"bad");
}

#[test]
fn ambiguous_sources_never_auto_merge() {
    let empty = Inventory::new();
    let a = Inventory::from([("scan-settings.json".to_string(), [1; 32])]);
    let b = Inventory::from([("scan-settings.json".to_string(), [2; 32])]);
    assert_eq!(select(&a, &b, true), Source::Conflict);
    assert_eq!(select(&a, &a, true), Source::Beside);
    assert_eq!(select(&a, &empty, false), Source::Confirm);
    assert_eq!(select(&empty, &a, false), Source::Confirm);
    assert_eq!(select(&empty, &empty, true), Source::Empty);
}

#[test]
fn roaming_upgrade_keeps_original_settings_and_future_fields() {
    let temp = tempfile::tempdir().unwrap();
    let local = temp.path().join("Local");
    let old = temp.path().join("Old");
    let roaming = temp.path().join("Roaming");
    fs::create_dir(&roaming).unwrap();
    let record = br#"{"autoScanFixedDrives":false,"future":{"custom":true}}"#;
    write_fixture(roaming.join("scan-settings.json"), record).unwrap();
    drop(prepare(&local, &old, &roaming, false, true).unwrap());
    assert_eq!(
        fs::read(local.join("data/scan-settings.json")).unwrap(),
        record
    );
    assert_eq!(
        fs::read(roaming.join("scan-settings.json")).unwrap(),
        record
    );
    assert!(!old.exists());
}

#[test]
fn first_legacy_document_after_an_empty_receipt_requires_confirmation() {
    for new_roaming in [true, false] {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path().join("Local");
        let legacy = temp.path().join("Old");
        let roaming = temp.path().join("Roaming");
        drop(prepare(&root, &legacy, &roaming, false, false).unwrap());
        let target = if new_roaming {
            roaming.clone()
        } else {
            legacy.join("data")
        };
        fs::create_dir_all(&target).unwrap();
        let sentinel = target.join("scan-settings.json");
        write_fixture(&sentinel, b"{}").unwrap();
        let mut confirms = 0;
        let denied = prepare_with_confirmation(&root, &legacy, &roaming, false, false, || {
            confirms += 1;
            Ok(false)
        });
        assert_eq!(denied.unwrap_err().kind(), ErrorKind::Interrupted);
        assert_eq!(confirms, 1);
        assert_eq!(fs::read(&sentinel).unwrap(), b"{}");
        assert!(!root.join("data/scan-settings.json").exists());
        drop(
            prepare_with_confirmation(&root, &legacy, &roaming, false, false, || Ok(true)).unwrap(),
        );
        assert_eq!(fs::read(&sentinel).unwrap(), b"{}");
        assert!(!root.join("data/scan-settings.json").exists());
    }
}
