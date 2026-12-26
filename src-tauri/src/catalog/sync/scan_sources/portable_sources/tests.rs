use super::*;
use crate::catalog::volumes::ResolvedFolder;
use std::path::Path;

fn configured(paths: Vec<String>) -> Vec<ResolvedFolder> {
    paths
        .into_iter()
        .map(|path| ResolvedFolder {
            configured: path.clone(),
            path,
            volume: None,
        })
        .collect()
}

#[test]
fn startup_keeps_cached_apps_when_a_drive_is_temporarily_absent() {
    let previous = (0..170)
        .map(|index| {
            let mut app = super::super::super::app(&format!("app-{index}"), "Editor");
            let drive = if index < 140 { "C" } else { "Q" };
            app.path = format!(r"{drive}:\Portable\Editor-{index}.exe");
            app.source_kind = crate::catalog::SourceKind::Portable;
            app
        })
        .collect::<Vec<_>>();
    let roots = roots_for(
        &[],
        true,
        SyncRequest::Startup,
        vec![PathBuf::from(r"C:\")],
        Some(&previous),
        |path| path == Path::new(r"C:\"),
    );
    let scanned = portable::scan_roots(
        portable::PortableScanInput {
            previous_apps: &previous,
            previous_index: &FilesystemIndex::default(),
            roots: &roots.scanned,
            retained_roots: &roots.retained,
            excluded: &[],
            mode: ScanMode::Incremental,
            max_duration: std::time::Duration::from_secs(1),
            verify_fingerprints: true,
            steps: &StepTracker::default(),
        },
        &|_| {},
        &|| false,
    );
    assert_eq!(scanned.apps.len(), 170);
}

#[test]
fn refresh_scans_explicit_roots_and_retains_fixed_drives() {
    let explicit = tempfile::tempdir().unwrap();
    let fixed = PathBuf::from(r"D:\");
    let roots = roots_for(
        &configured(vec![explicit.path().to_string_lossy().into_owned()]),
        true,
        SyncRequest::Refresh,
        vec![fixed.clone()],
        Some(&[]),
        |path| path.is_dir(),
    );

    assert_eq!(roots.scanned, vec![explicit.path().to_path_buf()]);
    assert_eq!(roots.retained, vec![fixed]);
}

#[test]
fn force_scan_removes_an_explicit_root_nested_under_a_fixed_drive() {
    let fixed = tempfile::tempdir().unwrap();
    let explicit = fixed.path().join("Tools");
    std::fs::create_dir_all(&explicit).unwrap();
    let roots = roots_for(
        &configured(vec![explicit.to_string_lossy().into_owned()]),
        true,
        SyncRequest::Force,
        vec![fixed.path().to_path_buf()],
        Some(&[]),
        |path| path.is_dir(),
    );

    assert_eq!(roots.scanned, vec![fixed.path().to_path_buf()]);
    assert!(roots.retained.is_empty());
}

#[test]
fn disabled_fixed_drive_scanning_neither_scans_nor_retains_fixed_drives() {
    let fixed = PathBuf::from(r"D:\");
    let roots = roots_for(
        &[],
        false,
        SyncRequest::Refresh,
        vec![fixed],
        Some(&[]),
        |path| path.is_dir(),
    );

    assert!(roots.scanned.is_empty());
    assert!(roots.retained.is_empty());
}

#[test]
fn only_a_cancelled_portable_scan_throws_away_what_it_found() {
    assert!(adopts_results(None));
    assert!(adopts_results(Some(StageStop::TimedOut)));
    assert!(adopts_results(Some(StageStop::EntryLimit)));
    assert!(!adopts_results(Some(StageStop::Cancelled)));
}

#[test]
fn detached_tracked_volume_retains_only_its_records_as_unavailable() {
    let mut app = super::super::super::app("portable", "Editor");
    app.path = r"F:\Apps\Editor.exe".into();
    app.scan_folder = Some(r"F:\Apps".into());
    app.volume_id = Some("12345678".into());
    let tracked = vec![TrackedVolume {
        folder: r"F:\Apps".into(),
        serial: "12345678".into(),
        label: String::new(),
        filesystem: String::new(),
        mounted_at: None,
    }];
    let mut apps = Vec::new();
    retain_offline_apps(&mut apps, &[app], &tracked, &tracked, &[], &[]);
    assert_eq!(apps.len(), 1);
    assert_eq!(
        apps[0].target_availability.as_deref(),
        Some("target.unverifiable.unmounted_volume")
    );
}

#[test]
fn offline_folders_on_same_volume_remain_distinct_after_one_is_removed() {
    let mut a = super::super::super::app("a", "A");
    a.path = r"F:\A\a.exe".into();
    a.scan_folder = Some(r"F:\A".into());
    a.volume_id = Some("12345678".into());
    let mut b = a.clone();
    b.id = "b".into();
    b.path = r"F:\B\b.exe".into();
    b.scan_folder = Some(r"F:\B".into());
    let tracked = [r"F:\A", r"F:\B"].map(|folder| TrackedVolume {
        folder: folder.into(),
        serial: "12345678".into(),
        label: String::new(),
        filesystem: String::new(),
        mounted_at: None,
    });
    let mut first = Vec::new();
    retain_offline_apps(&mut first, &[a, b], &tracked, &tracked, &[], &[]);
    let mut second = Vec::new();
    retain_offline_apps(&mut second, &first, &tracked[1..], &tracked, &[], &[]);
    assert_eq!(second.len(), 1);
    assert_eq!(second[0].id, "b");
}

#[test]
fn departed_volume_discards_scanned_records_and_index_without_touching_other_roots() {
    use crate::catalog::incremental::DirectoryRecord;
    let mut scan = portable::PortableScanResult {
        apps: vec![],
        filesystem_index: FilesystemIndex::default(),
        stop: None,
        incomplete_roots: 0,
        completed_roots: Vec::new(),
    };
    let mut tracked = vec![];
    for (root, serial) in [(r"F:\Tools", "12345678"), (r"G:\Tools", "87654321")] {
        let mut app = super::super::super::app(serial, "Tool");
        app.path = format!(r"{root}\Tool.exe");
        scan.apps.push(app.clone());
        scan.filesystem_index.directories.insert(
            root.into(),
            DirectoryRecord {
                modified_nanos: 0,
                child_directories: vec![],
                apps: vec![app],
                executables: Default::default(),
            },
        );
        tracked.push(TrackedVolume {
            folder: root.into(),
            serial: serial.into(),
            label: String::new(),
            filesystem: String::new(),
            mounted_at: Some(root.into()),
        });
    }
    assert_eq!(
        discard_departed_results(&mut scan, &mut tracked, |_, serial| serial == "87654321"),
        1
    );
    assert_eq!(scan.apps.len(), 1);
    assert_eq!(scan.filesystem_index.directories.len(), 1);
    assert_eq!(scan.apps[0].id, "87654321");
    assert_eq!(tracked[0].mounted_at, None);
    assert_eq!(tracked[1].mounted_at.as_deref(), Some(r"G:\Tools"));
}

#[test]
fn offline_volume_does_not_replace_active_record_with_same_path_id() {
    let mut live = super::super::super::app("same", "Live");
    live.path = r"G:\Tools\Editor.exe".into();
    live.scan_folder = Some(r"G:\Tools".into());
    live.volume_id = Some("12345678".into());
    let mut old = live.clone();
    old.name = "Offline".into();
    old.volume_id = Some("87654321".into());
    let tracked = [TrackedVolume {
        folder: r"G:\Tools".into(),
        serial: "87654321".into(),
        label: String::new(),
        filesystem: String::new(),
        mounted_at: None,
    }];
    let mut apps = vec![live];
    retain_offline_apps(&mut apps, &[old], &tracked, &tracked, &[], &[]);
    assert_eq!(apps.len(), 2);
    assert!(apps
        .iter()
        .any(|app| app.volume_id.as_deref() == Some("12345678")));
    assert!(apps
        .iter()
        .any(|app| app.volume_id.as_deref() == Some("87654321")));
}

#[test]
fn preference_and_scenario_identity_survives_remapped_volume_detach_and_return() {
    fn identities(app: AppInfo) -> (String, String) {
        let resolved = crate::catalog::dedup::deduplicate(
            vec![app],
            |_| crate::catalog::AppCategory::Other,
            crate::platform::windows::NameScript::Latin,
        );
        (
            resolved[0].canonical_identity.clone().unwrap(),
            resolved[0].preference_identity.clone().unwrap(),
        )
    }
    let mut online = super::super::super::app("tool", "Tool");
    online.source_kind = crate::catalog::SourceKind::Portable;
    online.path = r"G:\Tools\Tool.exe".into();
    online.scan_folder = Some(r"G:\Tools".into());
    online.volume_id = Some("12345678".into());
    online.product_name = Some("Tool".into());
    online.install_location = Some(r"G:\Tools".into());
    let previous_volumes = [TrackedVolume {
        folder: r"F:\Tools".into(),
        serial: "12345678".into(),
        label: String::new(),
        filesystem: String::new(),
        mounted_at: Some(r"G:\Tools".into()),
    }];
    let mut tracked = previous_volumes.clone();
    tracked[0].mounted_at = None;
    let mut offline = Vec::new();
    retain_offline_apps(
        &mut offline,
        &[online.clone()],
        &tracked,
        &previous_volumes,
        &[],
        &[],
    );
    assert_eq!(offline[0].scan_folder.as_deref(), Some(r"F:\Tools"));
    let mut returned = online.clone();
    returned.path = r"H:\Tools\Tool.exe".into();
    returned.scan_folder = Some(r"H:\Tools".into());
    returned.install_location = Some(r"H:\Tools".into());
    assert_eq!(identities(online.clone()), identities(offline[0].clone()));
    assert_eq!(identities(online.clone()), identities(returned));
    offline[0].target_availability = None;
    assert_eq!(
        identities(online.clone()),
        identities(offline[0].clone()),
        "availability may be refreshed before the portable scan"
    );
    let mut foreign_target = online;
    foreign_target.resolved_path = Some(r"C:OtherTool.exe".into());
    foreign_target.install_location = Some(r"C:Other".into());
    let mut untracked = foreign_target.clone();
    untracked.volume_id = None;
    untracked.scan_folder = None;
    assert_eq!(
        identities(foreign_target),
        identities(untracked),
        "an unrelated installation's letter must not be anchored to the removable volume"
    );
}

#[test]
fn partial_remap_keeps_unseen_same_volume_records() {
    let base = |id: &str, path: &str, serial: &str| {
        let mut app = super::super::super::app(id, id);
        app.path = path.into();
        app.scan_folder = Some(r"F:\Tools".into());
        app.volume_id = Some(serial.into());
        app
    };
    let old_a = base("old-a", r"F:\Tools\A.exe", "12345678");
    let old_b = base("old-b", r"F:\Tools\B.exe", "12345678");
    let foreign = base("foreign", r"F:\Tools\Foreign.exe", "87654321");
    let mut new_a = base("new-a", r"G:\Tools\A.exe", "12345678");
    new_a.scan_folder = Some(r"G:\Tools".into());
    let previous_volumes = [TrackedVolume {
        folder: r"F:\Tools".into(),
        serial: "12345678".into(),
        label: String::new(),
        filesystem: String::new(),
        mounted_at: Some(r"F:\Tools".into()),
    }];
    let mut tracked = previous_volumes.clone();
    tracked[0].mounted_at = Some(r"G:\Tools".into());
    let mut apps = vec![new_a.clone()];
    let previous = [old_a, old_b, foreign];
    retain_offline_apps(&mut apps, &previous, &tracked, &previous_volumes, &[], &[]);
    assert_eq!(apps.len(), 2);
    assert_eq!(apps[0], new_a);
    assert_eq!(apps[1].path, r"F:\Tools\B.exe");
    assert_eq!(
        apps[1].target_availability.as_deref(),
        Some("target.unverifiable.unmounted_volume")
    );
    let mut complete = vec![new_a.clone()];
    retain_offline_apps(
        &mut complete,
        &previous,
        &tracked,
        &previous_volumes,
        &[],
        &[PathBuf::from(r"G:\")],
    );
    assert_eq!(complete, vec![new_a]);
}
