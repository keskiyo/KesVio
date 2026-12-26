use super::*;

#[test]
fn learned_metadata_survives_restart_without_replacing_catalog_identity() {
    use crate::app_state::cached_app;

    let dir = tempfile::tempdir().unwrap();
    let app = cached_app("Editor", r"C:\Tools\Editor\Editor.exe");
    let apps = catalog::sanitize(vec![app]);
    let before = apps[0].clone();
    let mut document = CatalogCache {
        generation: 1,
        apps,
        ..CatalogCache::default()
    };

    apply_hydration_patches_to_document(
        &mut document,
        vec![(
            catalog::hydration::AppHydrationPatch {
                id: before.id.clone(),
                generation: 1,
                publisher: Some("Example Vendor".into()),
                product_name: Some("Example Editor".into()),
                install_location: Some(r"C:\Tools\Editor".into()),
                ..Default::default()
            },
            None,
        )],
    );
    cache::write_document(dir.path(), &document).unwrap();
    let persisted = cache::read_document(dir.path()).unwrap();
    assert_eq!(persisted.apps[0].publisher, before.publisher);
    assert!(persisted.learned_metadata.contains_key(&before.id));
    let observed = crate::catalog::sync::load_observed_document(dir.path()).unwrap();
    let after = &observed.apps[0];

    assert_eq!(after.id, before.id);
    assert_eq!(after.preference_identity, before.preference_identity);
    assert_eq!(after.category, before.category);
    assert_eq!(after.publisher.as_deref(), Some("Example Vendor"));
}

#[test]
fn hydration_patches_persist_metadata_without_embedding_icons() {
    use crate::app_state::cached_app;

    let mut first = cached_app("Code", r"C:\Code.exe");
    first.id = "code".into();
    let mut second = cached_app("Claude", r"C:\Claude.exe");
    second.id = "claude".into();
    second.icon_base64 = Some("data:image/png;base64,old".into());
    let mut document = CatalogCache {
        apps: vec![first, second],
        ..CatalogCache::default()
    };

    apply_hydration_patches_to_document(
        &mut document,
        vec![
            (
                catalog::hydration::AppHydrationPatch {
                    id: "code".into(),
                    generation: 1,
                    platform_kind: None,
                    icon_base64: Some("data:image/png;base64,new".into()),
                    description: None,
                    version: None,
                    publisher: None,
                    product_name: None,
                    original_filename: None,
                    install_location: None,
                    can_uninstall: None,
                },
                None,
            ),
            (
                catalog::hydration::AppHydrationPatch {
                    id: "claude".into(),
                    generation: 1,
                    platform_kind: None,
                    icon_base64: None,
                    description: None,
                    version: None,
                    publisher: None,
                    product_name: None,
                    original_filename: None,
                    install_location: None,
                    can_uninstall: None,
                },
                None,
            ),
        ],
    );

    assert_eq!(document.apps[0].icon_base64, None);
    assert_eq!(document.apps[1].icon_base64, None);
    assert!(!apply_hydration_patches_to_document(
        &mut document,
        vec![(
            catalog::hydration::AppHydrationPatch {
                id: "code".into(),
                generation: 1,
                icon_base64: Some("data:image/png;base64,another".into()),
                ..Default::default()
            },
            None
        )],
    ));
}

fn staged_icon(fingerprint: &str, bytes: &[u8]) -> HydrationOutcome {
    HydrationOutcome {
        patch: AppHydrationPatch {
            id: "editor".into(),
            ..Default::default()
        },
        pending_icon: Some((
            "volume:11111111|editor".into(),
            fingerprint.into(),
            bytes.to_vec(),
        )),
        metadata_fingerprint: None,
        verified_volume: None,
    }
}

#[test]
fn regression_late_icon_publication_cannot_recreate_or_sweep_after_reset_or_new_generation() {
    let directory = tempfile::tempdir().unwrap();
    let state = AppState::default();
    state.published_generation.store(7, Ordering::Release);
    let stored = catalog::scan_settings::read_stored(directory.path()).unwrap();
    let old = Publication {
        state: &state,
        directory: directory.path(),
        generation: 7,
        epoch: 0,
        stored: &stored,
    };
    let mut stale = vec![staged_icon(&"a".repeat(64), b"stale")];
    let id = "volume:11111111|editor";
    {
        let _guard = state.lock_sync();
        state.hydration_epoch.fetch_add(1, Ordering::AcqRel);
        catalog::icon_cache::clear(directory.path()).unwrap();
    }
    assert!(!old.publish_icons(&mut stale));
    assert!(!directory.path().join("icons").exists());

    state.published_generation.store(8, Ordering::Release);
    let current = Publication {
        state: &state,
        directory: directory.path(),
        generation: 8,
        epoch: 1,
        stored: &stored,
    };
    assert!(current.publish_icons(&mut vec![staged_icon(&"b".repeat(64), b"new")]));
    assert!(!old.publish_icons(&mut stale));
    assert_eq!(
        catalog::icon_cache::read_offline_icon(directory.path(), id),
        Some(b"new".to_vec())
    );

    assert!(current.publish_icons(&mut vec![
        staged_icon(&"c".repeat(64), b"older same-generation"),
        staged_icon(&"d".repeat(64), b"latest same-generation"),
    ]));
    assert_eq!(
        catalog::icon_cache::read_offline_icon(directory.path(), id),
        Some(b"latest same-generation".to_vec())
    );
    assert_eq!(
        std::fs::read_dir(directory.path().join("icons"))
            .unwrap()
            .count(),
        1
    );
}

#[test]
fn generation_alone_blocks_a_worker_held_before_publication() {
    let directory = tempfile::tempdir().unwrap();
    let state = AppState::default();
    state.published_generation.store(7, Ordering::Release);
    let stored = catalog::scan_settings::read_stored(directory.path()).unwrap();
    let old = Publication {
        state: &state,
        directory: directory.path(),
        generation: 7,
        epoch: 0,
        stored: &stored,
    };

    std::thread::scope(|scope| {
        let (ready, ready_rx) = std::sync::mpsc::channel();
        let (resume, resume_rx) = std::sync::mpsc::channel();
        let held = scope.spawn(move || {
            let mut batch = vec![staged_icon(&"a".repeat(64), b"stale")];
            ready.send(()).unwrap();
            resume_rx.recv().unwrap();
            old.publish_icons(&mut batch)
        });
        ready_rx.recv().unwrap();
        {
            let _guard = state.lock_sync();
            state.published_generation.store(8, Ordering::Release);
        }
        let latest = Publication {
            state: &state,
            directory: directory.path(),
            generation: 8,
            epoch: 0,
            stored: &stored,
        };
        assert!(latest.publish_icons(&mut vec![staged_icon(&"b".repeat(64), b"new")]));
        resume.send(()).unwrap();
        assert!(!held.join().unwrap());
    });
    assert_eq!(
        catalog::icon_cache::read_offline_icon(directory.path(), "volume:11111111|editor"),
        Some(b"new".to_vec())
    );
}

#[test]
fn failed_publication_keeps_last_offline_icon_and_leaves_no_temporary_file() {
    let directory = tempfile::tempdir().unwrap();
    let state = AppState::default();
    let stored = catalog::scan_settings::read_stored(directory.path()).unwrap();
    let publication = Publication {
        state: &state,
        directory: directory.path(),
        generation: 0,
        epoch: 0,
        stored: &stored,
    };
    let before = "a".repeat(64);
    let after = "b".repeat(64);
    let id = "volume:11111111|editor";
    assert!(publication.publish_icons(&mut vec![staged_icon(&before, b"old")]));
    let icons = directory.path().join("icons");
    let file = std::fs::read_dir(&icons)
        .unwrap()
        .next()
        .unwrap()
        .unwrap()
        .file_name()
        .to_string_lossy()
        .replace(&before, &after);
    std::fs::create_dir(icons.join(file)).unwrap();
    assert!(publication.publish_icons(&mut vec![staged_icon(&after, b"new")]));
    assert_eq!(
        catalog::icon_cache::read_icon(directory.path(), id, &before),
        Some(b"old".to_vec())
    );
    assert_eq!(
        catalog::icon_cache::read_offline_icon(directory.path(), id),
        Some(b"old".to_vec())
    );
    assert_eq!(std::fs::read_dir(icons).unwrap().count(), 2);
}

#[test]
fn duplicate_mounted_serial_prevents_publication_without_probing_the_foreign_path() {
    use crate::platform::windows::volumes::{MountedVolume, VolumeIdentity};
    let mounted = |letter| MountedVolume {
        letter,
        identity: VolumeIdentity {
            serial: 0x11111111,
            label: String::new(),
            filesystem: String::new(),
        },
    };
    let mut verified = staged_icon(&"a".repeat(64), b"icon");
    verified.verified_volume = Some((r"F:\Tools\Editor.exe".into(), "11111111".into()));
    let mut batch = vec![verified];
    super::publication::retain_verified_volumes(
        &mut batch,
        &[mounted('F'), mounted('G')],
        |_, _| panic!("duplicate must not probe path"),
    );
    assert!(batch.is_empty());
    let mut verified = staged_icon(&"a".repeat(64), b"icon");
    verified.verified_volume = Some((r"F:\Tools\Editor.exe".into(), "11111111".into()));
    let mut batch = vec![verified];
    super::publication::retain_verified_volumes(&mut batch, &[mounted('F')], |path, serial| {
        path == r"F:\Tools\Editor.exe" && serial == "11111111"
    });
    assert_eq!(batch.len(), 1);
}
