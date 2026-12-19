use super::*;
use crate::paths::layout::prepare;
use crate::platform::windows::storage_owner::write_fixture;
use std::process::Command;

const CUT: &str = "KESVIO_TEST_INTERRUPT_AT";

pub(super) fn checkpoint(phase: &str) {
    if std::env::var(CUT).as_deref() == Ok(phase) {
        std::process::exit(77);
    }
}

fn launch(base: &Path) -> io::Result<File> {
    prepare(
        &base.join("Local"),
        &base.join("KesVioData"),
        &base.join("Roaming"),
        false,
        true,
    )
}

#[test]
fn retry_after_process_exit() {
    if std::env::var_os(CUT).is_some() {
        let base = std::env::current_dir().unwrap();
        assert!(base.starts_with(std::env::temp_dir()));
        assert!(base.join("KesVioData/data/apps-cache.json").is_file());
        drop(launch(&base).unwrap());
        panic!("checkpoint was not reached");
    }
    let records = [
        br#"{"schemaVersion":12,"generation":2,"apps":[]}"#.as_slice(),
        br#"{"schemaVersion":11,"generation":1,"apps":[]}"#,
        br#"{"autoScanFixedDrives":false,"unknown":7}"#,
        br#"{"version":1,"binding":{"ctrl":false,"alt":false,"win":true,"shift":true,"key":"KeyQ"}}"#,
        br#"{"version":1,"hideToTray":false}"#,
    ];
    assert_eq!(DOCUMENTS.len(), records.len());
    for phase in ["receipt"]
        .into_iter()
        .chain(DOCUMENTS.iter().copied())
        .chain(["validated", "published"])
    {
        let temp = tempfile::tempdir().unwrap();
        let base = temp.path().join("Проверка обновления");
        let old = base.join("KesVioData/data");
        let new = base.join("Local/data");
        fs::create_dir_all(&old).unwrap();
        for (name, bytes) in DOCUMENTS.iter().zip(records) {
            write_fixture(old.join(name), bytes).unwrap();
        }
        let child = Command::new(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "paths::migration::interruption::retry_after_process_exit",
            ])
            .current_dir(&base)
            .env(CUT, phase)
            .output()
            .unwrap();
        assert_eq!(child.status.code(), Some(77), "{phase}: {child:?}");
        assert_eq!(new.exists(), phase == "published");
        drop(launch(&base).unwrap());
        let receipt = fs::read(new.join("layout.json")).unwrap();
        drop(launch(&base).unwrap());
        assert_eq!(fs::read(new.join("layout.json")).unwrap(), receipt);
        for (name, bytes) in DOCUMENTS.iter().zip(records) {
            assert_eq!(fs::read(old.join(name)).unwrap(), bytes);
            assert_eq!(fs::read(new.join(name)).unwrap(), bytes);
        }
    }
}

#[test]
fn disk_full_before_publication_leaves_originals_for_retry() {
    let temp = tempfile::tempdir().unwrap();
    let base = temp.path();
    let old = base.join("KesVioData/data");
    let new = base.join("Local/data");
    fs::create_dir_all(&old).unwrap();
    fs::create_dir(base.join("Local")).unwrap();
    let bytes = br#"{"autoScanFixedDrives":false,"extra":"kept"}"#;
    let name = "scan-settings.json";
    write_fixture(old.join(name), bytes).unwrap();
    let err = migrate(&new, Some(&old), b"test", |stage| {
        assert_eq!(fs::read(stage.join(name))?, bytes);
        Err(ErrorKind::StorageFull.into())
    })
    .unwrap_err();
    assert_eq!(err.kind(), ErrorKind::StorageFull);
    assert!(!new.exists());
    assert_eq!(fs::read(old.join(name)).unwrap(), bytes);
    drop(launch(base).unwrap());
    assert_eq!(fs::read(new.join(name)).unwrap(), bytes);
}
