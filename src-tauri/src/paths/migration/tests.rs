use super::*;
use crate::platform::windows::storage_owner::write_fixture;

fn previous_folder() -> tempfile::TempDir {
    let previous = tempfile::tempdir().unwrap();
    write_fixture(previous.path().join("apps-cache.json"), "{}").unwrap();
    write_fixture(previous.path().join("scan-settings.json"), "{}").unwrap();
    fs::create_dir(previous.path().join("icons")).unwrap();
    fs::write(previous.path().join("icons").join("a.png"), []).unwrap();
    previous
}

#[test]
fn documents_move_across_once_and_the_previous_folder_survives() {
    let previous = previous_folder();
    let root = tempfile::tempdir().unwrap();
    let destination = root.path().join("data");

    assert_eq!(copy_documents(&destination, previous.path()).unwrap(), 2);

    assert_eq!(
        fs::read_to_string(destination.join("apps-cache.json")).unwrap(),
        "{}"
    );
    assert!(destination.join("scan-settings.json").is_file());
    assert!(!destination.join("icons").exists());
    assert!(previous.path().join("apps-cache.json").is_file());
}

#[test]
fn locked_settings_do_not_publish_a_partial_catalog_and_retry_recovers() {
    use std::os::windows::fs::OpenOptionsExt;
    let previous = previous_folder();
    let root = tempfile::tempdir().unwrap();
    let destination = root.path().join("data");
    let settings = previous.path().join("scan-settings.json");
    let held = fs::OpenOptions::new()
        .read(true)
        .share_mode(0)
        .open(&settings)
        .unwrap();
    assert!(copy_documents(&destination, previous.path()).is_err());
    assert!(!destination.exists());
    drop(held);
    assert_eq!(copy_documents(&destination, previous.path()).unwrap(), 2);
    assert_eq!(
        fs::read(destination.join("scan-settings.json")).unwrap(),
        fs::read(settings).unwrap()
    );
}

#[test]
fn an_existing_destination_is_never_refilled() {
    let previous = previous_folder();
    let root = tempfile::tempdir().unwrap();
    let destination = root.path().join("data");
    fs::create_dir_all(&destination).unwrap();

    assert_eq!(copy_documents(&destination, previous.path()).unwrap(), 0);
    assert!(!destination.join("apps-cache.json").exists());
}

#[test]
fn a_missing_previous_folder_is_not_a_failure() {
    let root = tempfile::tempdir().unwrap();
    let destination = root.path().join("data");

    assert_eq!(
        copy_documents(&destination, &root.path().join("absent")).unwrap(),
        0
    );
    assert!(!destination.exists());
}
#[test]
fn only_owned_documents_are_copied_byte_for_byte_once() {
    let root = tempfile::tempdir().unwrap();
    let previous = root.path().join("previous");
    let target = root.path().join("data");
    fs::create_dir(&previous).unwrap();
    for name in DOCUMENTS {
        write_fixture(previous.join(name), format!(r#"{{"unknown":"{name}"}}"#)).unwrap();
    }
    fs::write(previous.join("private.json"), "unrelated").unwrap();
    fs::write(previous.join("apps-cache.json.tmp"), "partial").unwrap();
    assert_eq!(copy_documents(&target, &previous).unwrap(), DOCUMENTS.len());
    assert_eq!(fs::read_dir(&target).unwrap().count(), DOCUMENTS.len() + 1);
    for name in DOCUMENTS {
        assert_eq!(
            fs::read(target.join(name)).unwrap(),
            fs::read(previous.join(name)).unwrap()
        );
    }
    fs::write(target.join("scan-settings.json"), "edited").unwrap();
    assert_eq!(copy_documents(&target, &previous).unwrap(), 0);
    assert_eq!(
        fs::read(target.join("scan-settings.json")).unwrap(),
        b"edited"
    );
}

#[test]
fn conflicting_destination_created_during_copy_survives() {
    let root = tempfile::tempdir().unwrap();
    let stage = root.path().join("staging");
    let target = root.path().join("data");
    fs::create_dir(&stage).unwrap();
    fs::create_dir(&target).unwrap();
    let name = "window-state.json";
    fs::write(target.join(name), "new").unwrap();
    let source = root.path().join(name);
    fs::write(&source, "old").unwrap();
    let mut files = [(name, File::open(&source).unwrap())];
    assert!(publish(&stage, &target, &mut files, &mut Vec::new(), |_| Ok(())).is_err());
    assert_eq!(fs::read(target.join(name)).unwrap(), b"new");
    assert_eq!(fs::read(source).unwrap(), b"old");
}

#[test]
fn partial_stage_is_never_used_as_a_source() {
    let root = tempfile::tempdir().unwrap();
    let stage = root.path().join(".migration-123-456");
    let target = root.path().join("data");
    fs::create_dir(&stage).unwrap();
    fs::write(stage.join("apps-cache.json"), "partial").unwrap();
    write_fixture(root.path().join("apps-cache.json"), "original").unwrap();
    assert_eq!(copy_documents(&target, root.path()).unwrap(), 1);
    assert_eq!(
        fs::read(target.join("apps-cache.json")).unwrap(),
        b"original"
    );
    assert_eq!(fs::read(stage.join("apps-cache.json")).unwrap(), b"partial");
}
