use crate::catalog;
use crate::catalog::cache::{self, CatalogCache};
use std::path::Path;

pub(crate) fn load_sanitized_document(app_data_dir: &Path) -> Option<CatalogCache> {
    let mut document = cache::read_document(app_data_dir)?;
    if sanitize_snapshot(&mut document)
        && !newer_generation_on_disk(app_data_dir, document.generation)
    {
        let _ = cache::write_document(app_data_dir, &document);
    }
    for app in &mut document.apps {
        app.icon_base64 = None;
    }
    Some(document)
}

fn sanitize_snapshot(document: &mut CatalogCache) -> bool {
    let original = std::mem::take(&mut document.apps);
    document.apps = catalog::sanitize(original.clone());
    let prior_migrations = document.legacy_preference_migrations.len();
    super::identity_migration::attach(
        &original,
        &mut document.apps,
        &mut document.legacy_preference_migrations,
    );
    document.retain_learned_metadata();
    document.app_details =
        crate::catalog::details::retain_cached_details(&document.app_details, &document.apps);
    document.apps != original || document.legacy_preference_migrations.len() != prior_migrations
}

pub(crate) fn load_observed_document(app_data_dir: &Path) -> Option<CatalogCache> {
    let mut document = match catalog::scan_settings::read_stored(app_data_dir) {
        Ok(stored) => {
            let mut document = load_sanitized_document(app_data_dir)?;
            super::folder_scope::project_cache(&mut document, &stored);
            document
        }
        Err(error) => {
            log::warn!("Scan settings unavailable; preserving the unprojected catalog: {error}");
            let mut document = cache::read_hydration_document(app_data_dir)?;
            sanitize_snapshot(&mut document);
            document.diagnostics = None;
            for app in &mut document.apps {
                app.icon_base64 = None;
            }
            document
        }
    };
    if !document.volumes.is_empty() || document.apps.iter().any(|app| app.volume_id.is_some()) {
        refresh_observed_volume_availability(
            &mut document,
            &crate::platform::windows::volumes::mounted_volumes(),
        );
    }
    document.apply_learned_metadata();
    Some(document)
}

fn refresh_observed_volume_availability(
    document: &mut CatalogCache,
    mounted: &[crate::platform::windows::volumes::MountedVolume],
) {
    refresh_cached_volume_availability(&mut document.apps, mounted);
    for volume in &mut document.volumes {
        if volume.mounted_at.as_deref().is_some_and(|path| {
            !crate::catalog::volumes::folder_letter(path).is_some_and(|letter| {
                crate::catalog::volumes::unique_serial_at_letter(mounted, letter, &volume.serial)
            })
        }) {
            volume.mounted_at = None;
        }
    }
}
pub(super) fn refresh_cached_volume_availability(
    apps: &mut [crate::catalog::AppInfo],
    mounted: &[crate::platform::windows::volumes::MountedVolume],
) {
    for app in apps {
        let Some(serial) = app.volume_id.as_deref() else {
            continue;
        };
        let matches = crate::catalog::volumes::folder_letter(&app.path).is_some_and(|letter| {
            crate::catalog::volumes::unique_serial_at_letter(mounted, letter, serial)
        });
        if !matches {
            app.target_availability = Some("target.unverifiable.unmounted_volume".into());
        } else if app.target_availability.as_deref() == Some("target.unverifiable.unmounted_volume")
        {
            app.target_availability = None;
        }
    }
}

fn newer_generation_on_disk(app_data_dir: &Path, generation: u64) -> bool {
    cache::stored_generation(app_data_dir).is_some_and(|current| current > generation)
}

#[cfg(test)]
fn load_sanitized_cache(app_data_dir: &Path) -> Option<Vec<crate::catalog::AppInfo>> {
    load_sanitized_document(app_data_dir).map(|document| document.apps)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::app_state::cached_app;
    use crate::catalog::cache::CachedAppDetails;
    use crate::catalog::AppDetails;
    use std::collections::BTreeMap;

    const CACHED_ICON: &str = "data:image/png;base64,cached";

    fn with_icon(name: &str, path: &str) -> crate::catalog::AppInfo {
        let mut app = cached_app(name, path);
        app.icon_base64 = Some(CACHED_ICON.into());
        app
    }

    fn settled(apps: Vec<crate::catalog::AppInfo>) -> Vec<crate::catalog::AppInfo> {
        let mut settled = crate::catalog::sanitize(apps);
        for app in &mut settled {
            app.icon_base64 = Some(CACHED_ICON.into());
        }
        settled
    }

    #[test]
    fn legacy_offline_volume_preference_migration_survives_cold_start() {
        let dir = tempfile::tempdir().unwrap();
        let mut app = cached_app("Editor", r"H:\Apps\Editor.exe");
        app.source_kind = crate::catalog::SourceKind::Portable;
        app.resolved_path = Some(app.path.clone());
        app.id = r"target:h:\apps\editor.exe".into();
        app.scan_folder = Some(r"F:\Apps".into());
        app.volume_id = Some("a1b2c3d4".into());
        app.target_availability = Some("target.unverifiable.unmounted_volume".into());
        let old_canonical =
            "identity:a2869c01c4716dab2ae71a264cd1ed505e9e0f5179f4c864f2480eac5c3f8e8f";
        let old_preference =
            "preference:4b7a7293039f11d3b2bef7e80ebd97f28988d712808ad399bf571adb6c5baf4d";
        app.canonical_identity = Some(old_canonical.into());
        app.preference_identity = Some(old_preference.into());
        let document = CatalogCache {
            schema_version: 12,
            apps: vec![app],
            ..CatalogCache::default()
        };
        cache::write_document(dir.path(), &document).unwrap();
        let migrated = load_sanitized_document(dir.path()).unwrap();
        let app = &migrated.apps[0];
        assert_eq!(
            app.preference_identity.as_deref(),
            Some("preference:4f4d332ee5ba77908bd3e33decc530e0a1c1e7f4e1095966ab62e1e7f4956f66")
        );
        let dto = serde_json::to_value(crate::catalog::CatalogAppDto::from(app)).unwrap();
        assert_eq!(
            dto["legacyPreferenceIdentities"],
            serde_json::json!([old_canonical, old_preference])
        );
        let rebooted = load_sanitized_document(dir.path()).unwrap();
        assert_eq!(rebooted.apps, migrated.apps);
    }

    #[test]
    fn a_settled_document_is_not_rewritten_to_strip_its_icons() {
        let dir = tempfile::tempdir().unwrap();
        cache::write_document(
            dir.path(),
            &CatalogCache {
                apps: settled(vec![with_icon("Editor", r"C:\Editor.exe")]),
                ..CatalogCache::default()
            },
        )
        .unwrap();
        let path = dir.path().join("apps-cache.json");
        let before = std::fs::read(&path).unwrap();

        let loaded = load_sanitized_document(dir.path()).unwrap();

        assert!(loaded.apps.iter().all(|app| app.icon_base64.is_none()));
        assert_eq!(std::fs::read(&path).unwrap(), before);
    }

    #[test]
    fn a_rewritten_document_keeps_the_icons_the_caller_does_not_receive() {
        let dir = tempfile::tempdir().unwrap();
        let mut shell_shortcut = with_icon("Windows Kits", r"C:\Menu\Windows Kits.lnk");
        shell_shortcut.resolved_path = Some(r"C:\Windows\explorer.exe".into());
        shell_shortcut.launch_arguments =
            Some(r#""C:\Program Files (x86)\Windows Kits\10\""#.into());
        cache::write_document(
            dir.path(),
            &CatalogCache {
                apps: vec![shell_shortcut, with_icon("Editor", r"C:\Editor.exe")],
                ..CatalogCache::default()
            },
        )
        .unwrap();

        let loaded = load_sanitized_document(dir.path()).unwrap();

        assert!(loaded.apps.iter().all(|app| app.icon_base64.is_none()));
        let stored = cache::read_document(dir.path()).unwrap();
        assert_eq!(stored.apps.len(), 1);
        assert_eq!(stored.apps[0].icon_base64.as_deref(), Some(CACHED_ICON));
    }

    #[test]
    fn loads_and_persists_a_sanitized_cache() {
        let dir = tempfile::tempdir().unwrap();
        let mut shell_shortcut = cached_app("Windows Kits", r"C:\Menu\Windows Kits.lnk");
        shell_shortcut.resolved_path = Some(r"C:\Windows\explorer.exe".into());
        shell_shortcut.launch_arguments =
            Some(r#""C:\Program Files (x86)\Windows Kits\10\""#.into());
        cache::write_document(
            dir.path(),
            &CatalogCache {
                apps: vec![
                    shell_shortcut,
                    cached_app("Visual Studio Code", r"C:\Code.exe"),
                ],
                ..CatalogCache::default()
            },
        )
        .unwrap();
        let apps = load_sanitized_cache(dir.path()).unwrap();
        assert_eq!(apps.len(), 1);
        assert_eq!(cache::read_document(dir.path()).unwrap().apps.len(), 1);
    }

    #[test]
    fn sanitize_write_back_does_not_replace_a_newer_generation() {
        let dir = tempfile::tempdir().unwrap();
        cache::write_document(
            dir.path(),
            &CatalogCache {
                generation: 9,
                apps: vec![cached_app("Editor", r"C:\Editor.exe")],
                ..CatalogCache::default()
            },
        )
        .unwrap();

        assert!(newer_generation_on_disk(dir.path(), 8));
        assert!(!newer_generation_on_disk(dir.path(), 9));
        assert!(!newer_generation_on_disk(dir.path(), 10));
    }

    #[test]
    fn sanitize_write_back_is_skipped_when_the_cache_moved_ahead() {
        let dir = tempfile::tempdir().unwrap();
        let stale = CatalogCache {
            generation: 1,
            apps: vec![
                cached_app(
                    "Visual Studio Installer",
                    "Microsoft.VisualStudio.Installer",
                ),
                cached_app("Editor", r"C:\Editor.exe"),
            ],
            ..CatalogCache::default()
        };
        cache::write_document(
            dir.path(),
            &CatalogCache {
                generation: 7,
                apps: vec![cached_app("Editor", r"C:\Editor.exe")],
                ..CatalogCache::default()
            },
        )
        .unwrap();

        assert!(newer_generation_on_disk(dir.path(), stale.generation));
        assert_eq!(cache::read_document(dir.path()).unwrap().generation, 7);
    }

    #[test]
    fn a_registered_product_keeps_its_flag_and_its_score_across_a_cache_round_trip() {
        let dir = tempfile::tempdir().unwrap();
        let mut app = cached_app("Editor", r"C:\Editor.exe");
        app.can_uninstall = true;
        crate::catalog::visibility::apply_visibility(&mut app);
        let scored = app.visibility_score;
        assert!(app
            .visibility_reasons
            .contains(&crate::catalog::VisibilityReason::RegisteredProduct));
        cache::write_document(
            dir.path(),
            &CatalogCache {
                apps: vec![app],
                ..CatalogCache::default()
            },
        )
        .unwrap();

        let apps = load_sanitized_cache(dir.path()).unwrap();

        assert!(apps[0].can_uninstall);
        assert_eq!(apps[0].visibility_score, scored);
        assert!(apps[0]
            .visibility_reasons
            .contains(&crate::catalog::VisibilityReason::RegisteredProduct));
    }

    #[test]
    fn sanitize_write_back_removes_details_for_removed_cards_only() {
        let dir = tempfile::tempdir().unwrap();
        let mut removed = cached_app(
            "Visual Studio Installer",
            "Microsoft.VisualStudio.Installer",
        );
        removed.id = "removed".into();
        let mut kept = cached_app("Editor", r"C:\Editor.exe");
        let kept_id = crate::catalog::sanitize(vec![kept.clone()])
            .pop()
            .unwrap()
            .id;
        kept.id = kept_id.clone();
        let cached = |fingerprint: &str| CachedAppDetails {
            fingerprint: fingerprint.into(),
            details: AppDetails::default(),
        };
        cache::write_document(
            dir.path(),
            &CatalogCache {
                apps: vec![removed, kept],
                app_details: BTreeMap::from([
                    ("removed".into(), cached("old")),
                    (kept_id.clone(), cached("current")),
                ]),
                ..CatalogCache::default()
            },
        )
        .unwrap();

        let document = load_sanitized_document(dir.path()).unwrap();

        assert!(document.app_details.contains_key(&kept_id));
        assert!(!document.app_details.contains_key("removed"));
    }
    #[test]
    fn cache_first_marks_tracked_records_unavailable_when_letter_is_reused() {
        let mut app = cached_app("Editor", r"F:\Apps\Editor.exe");
        app.volume_id = Some("12345678".into());
        app.target_availability = Some("target.present".into());
        let mounted = vec![crate::platform::windows::volumes::MountedVolume {
            letter: 'F',
            identity: crate::platform::windows::volumes::VolumeIdentity {
                serial: 0x87654321,
                label: String::new(),
                filesystem: String::new(),
            },
        }];
        refresh_cached_volume_availability(std::slice::from_mut(&mut app), &mounted);
        assert_eq!(
            app.target_availability.as_deref(),
            Some("target.unverifiable.unmounted_volume")
        );
    }

    #[test]
    fn cold_start_remembers_ambiguous_volume_as_unmounted_for_clone_removal_recovery() {
        use crate::catalog::volumes::TrackedVolume;
        use crate::platform::windows::volumes::{MountedVolume, VolumeIdentity};
        let mut document = CatalogCache::default();
        let mut app = cached_app("Editor", r"F:\Tools\editor.exe");
        app.volume_id = Some("12345678".into());
        document.apps.push(app);
        document.volumes.push(TrackedVolume {
            folder: r"F:\Tools".into(),
            serial: "12345678".into(),
            label: String::new(),
            filesystem: String::new(),
            mounted_at: Some(r"F:\Tools".into()),
        });
        let mounted = |letter| MountedVolume {
            letter,
            identity: VolumeIdentity {
                serial: 0x12345678,
                label: String::new(),
                filesystem: String::new(),
            },
        };
        let clones = [mounted('F'), mounted('G')];
        refresh_observed_volume_availability(&mut document, &clones);
        assert_eq!(
            document.apps[0].target_availability.as_deref(),
            Some("target.unverifiable.unmounted_volume")
        );
        assert_eq!(document.volumes[0].mounted_at, None);
        assert!(super::super::volumes::has_recovered_volume(
            &document.volumes,
            &clones[..1]
        ));
    }

    #[test]
    fn duplicate_serial_is_unavailable_at_original_letter_until_one_remains() {
        use crate::platform::windows::volumes::{MountedVolume, VolumeIdentity};
        let mut app = cached_app("Editor", r"F:\Tools\editor.exe");
        app.volume_id = Some("12345678".into());
        app.target_availability = Some("target.present".into());
        let mounted = |letter| MountedVolume {
            letter,
            identity: VolumeIdentity {
                serial: 0x12345678,
                label: String::new(),
                filesystem: String::new(),
            },
        };
        let clones = [mounted('F'), mounted('G')];
        refresh_cached_volume_availability(std::slice::from_mut(&mut app), &clones);
        assert_eq!(
            app.target_availability.as_deref(),
            Some("target.unverifiable.unmounted_volume")
        );
        refresh_cached_volume_availability(std::slice::from_mut(&mut app), &clones[..1]);
        assert_eq!(app.target_availability, None);
    }

    #[test]
    fn invalid_scan_settings_preserves_committed_catalog() {
        let dir = tempfile::tempdir().unwrap();
        let mut a = cached_app("A", r"F:\Apps\A.exe");
        a.scan_folder = Some(r"F:\Apps".into());
        let b = cached_app("B", r"C:\Apps\B.exe");
        let document = CatalogCache {
            apps: vec![a, b],
            volumes: vec![crate::catalog::volumes::TrackedVolume {
                folder: r"F:\Apps".into(),
                serial: "12345678".into(),
                label: String::new(),
                filesystem: String::new(),
                mounted_at: None,
            }],
            ..Default::default()
        };
        cache::write_document(dir.path(), &document).unwrap();
        let cache_path = dir.path().join("apps-cache.json");
        let settings_path = dir.path().join("scan-settings.json");
        let before = std::fs::read(&cache_path).unwrap();
        for invalid in [
            "not json",
            r#"{"autoScanFixedDrives":true,"includedPaths":["F:\\Apps"],"volumeBindings":{"f:/apps":"12345678","F:\\Apps":"87654321"}}"#,
        ] {
            std::fs::write(&settings_path, invalid).unwrap();
            assert!(catalog::scan_settings::read_stored(dir.path()).is_err());
            let loaded = load_observed_document(dir.path()).unwrap();
            assert_eq!(loaded.apps.len(), 2);
            assert_eq!(loaded.volumes, document.volumes);
            assert_eq!(std::fs::read(&cache_path).unwrap(), before);
            assert_eq!(std::fs::read_to_string(&settings_path).unwrap(), invalid);
        }
        let valid = br#"{"autoScanFixedDrives":true,"includedPaths":["F:\\Apps"]}"#;
        std::fs::write(&settings_path, valid).unwrap();
        {
            use std::os::windows::fs::OpenOptionsExt;
            let _locked = std::fs::OpenOptions::new()
                .read(true)
                .share_mode(0)
                .open(&settings_path)
                .unwrap();
            assert!(catalog::scan_settings::read_stored(dir.path()).is_err());
            assert_eq!(load_observed_document(dir.path()).unwrap().apps.len(), 2);
            assert_eq!(std::fs::read(&cache_path).unwrap(), before);
        }
        assert_eq!(std::fs::read(&settings_path).unwrap(), valid);
        assert!(catalog::scan_settings::read_stored(dir.path()).is_ok());
        std::fs::remove_file(&settings_path).unwrap();
        assert!(catalog::scan_settings::read_stored(dir.path()).is_err());
        assert_eq!(load_observed_document(dir.path()).unwrap().apps.len(), 2);
        assert_eq!(std::fs::read(&cache_path).unwrap(), before);
    }
}
