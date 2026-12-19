use super::*;
use crate::platform::windows::storage_owner::write_fixture;
use std::process::Command;

#[test]
fn read_only_source_and_independent_local_profiles_survive_reopens() {
    let temp = tempfile::tempdir().unwrap();
    let base = temp.path();
    let legacy = base.join("KesVioData");
    let first = base.join("Local A");
    let second = base.join("Local B");
    let roaming = base.join("Roaming");
    let name = "data/scan-settings.json";
    let source = legacy.join(name);
    fs::create_dir_all(legacy.join("data")).unwrap();
    let bytes = br#"{"autoScanFixedDrives":false,"extra":"original"}"#;
    write_fixture(&source, bytes).unwrap();
    let original = fs::metadata(&source).unwrap().permissions();
    let mut permissions = original.clone();
    permissions.set_readonly(true);
    fs::set_permissions(&source, permissions).unwrap();
    let first_lease = prepare(&first, &legacy, &roaming, false, true).unwrap();
    let second_lease = prepare(&second, &legacy, &roaming, false, true).unwrap();
    assert_eq!(fs::read(first.join(name)).unwrap(), bytes);
    fs::write(first.join(name), b"{}").unwrap();
    drop((first_lease, second_lease));
    for path in [&first, &second] {
        drop(prepare(path, &legacy, &roaming, false, true).unwrap());
    }
    assert_eq!(fs::read(first.join(name)).unwrap(), b"{}");
    assert_eq!(fs::read(second.join(name)).unwrap(), bytes);
    assert_eq!(fs::read(&source).unwrap(), bytes);
    assert!(fs::metadata(&source).unwrap().permissions().readonly());
    fs::set_permissions(source, original).unwrap();
}

#[test]
fn redirected_source_and_destination_never_touch_the_target() {
    let temp = tempfile::tempdir().unwrap();
    let base = temp.path();
    let target = base.join("outside");
    let link = base.join("redirected");
    let local = base.join("Local");
    let roaming = base.join("Roaming");
    fs::create_dir(&target).unwrap();
    let sentinel = target.join("scan-settings.json");
    fs::write(&sentinel, b"{}").unwrap();
    let result = Command::new("powershell.exe")
        .current_dir(base)
        .args(["-NoProfile", "-NonInteractive", "-Command",
            "New-Item -ItemType Junction -Path redirected -Target (Resolve-Path outside).Path -ErrorAction Stop"])
        .output()
        .unwrap();
    assert!(result.status.success(), "{result:?}");
    for (root, old) in [(&local, &link), (&link, &roaming)] {
        assert_eq!(
            prepare(root, &roaming, old, false, true)
                .unwrap_err()
                .kind(),
            ErrorKind::InvalidInput
        );
    }
    assert!(!local.join("data").exists());
    assert_eq!(fs::read(&sentinel).unwrap(), b"{}");
    assert_eq!(fs::read_dir(&target).unwrap().count(), 1);
    fs::remove_dir(link).unwrap();
}
