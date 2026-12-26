use crate::catalog::cache::CatalogCache;
use crate::catalog::scan_settings::{folder_key, StoredScanSettings};
use crate::catalog::volumes::TrackedVolume;
use crate::catalog::{self, AppInfo};
use std::collections::HashSet;

fn same_path(left: &str, right: &str) -> bool {
    folder_key(left) == folder_key(right)
}

fn within_any(path: &str, lowercase_roots: &[String]) -> bool {
    if lowercase_roots.is_empty() {
        return false;
    }
    let path = path.to_lowercase();
    lowercase_roots
        .iter()
        .any(|root| catalog::path_is_within(&path, root))
}

fn binding_matches(
    settings: &StoredScanSettings,
    included: &HashSet<String>,
    volume: &TrackedVolume,
) -> bool {
    let key = folder_key(&volume.folder);
    included.contains(&key)
        && settings.volume_bindings.get(&key).is_none_or(|value| {
            value
                .as_deref()
                .is_some_and(|serial| serial.eq_ignore_ascii_case(&volume.serial))
        })
}

fn volume_for(app: &AppInfo, volumes: &[TrackedVolume]) -> Option<usize> {
    volumes.iter().position(|volume| {
        app.volume_id
            .as_deref()
            .is_some_and(|serial| serial.eq_ignore_ascii_case(&volume.serial))
            && app.scan_folder.as_deref().is_some_and(|folder| {
                same_path(folder, &volume.folder)
                    || volume
                        .mounted_at
                        .as_deref()
                        .is_some_and(|mounted| same_path(folder, mounted))
            })
    })
}

pub(super) fn project_cache(document: &mut CatalogCache, settings: &StoredScanSettings) {
    let included = settings
        .settings
        .included_paths
        .iter()
        .map(|path| folder_key(path))
        .collect::<HashSet<_>>();
    let excluded = settings
        .settings
        .excluded_paths
        .iter()
        .map(|path| path.to_lowercase())
        .collect::<Vec<_>>();
    let volumes = std::mem::take(&mut document.volumes);
    let mut invalid_roots = Vec::new();
    let accepted: HashSet<_> = volumes
        .iter()
        .enumerate()
        .filter_map(|(index, volume)| {
            if binding_matches(settings, &included, volume) {
                Some(index)
            } else {
                invalid_roots.push(volume.folder.to_lowercase());
                invalid_roots.extend(volume.mounted_at.as_deref().map(str::to_lowercase));
                None
            }
        })
        .collect();
    for path in &settings.settings.included_paths {
        if settings.volume_bindings.contains_key(&folder_key(path))
            && !accepted.iter().any(|index| {
                volumes
                    .get(*index)
                    .is_some_and(|volume| same_path(&volume.folder, path))
            })
        {
            invalid_roots.push(path.to_lowercase());
        }
    }
    let keep = |app: &AppInfo| {
        if app.volume_id.is_none()
            && app.scan_folder.is_none()
            && app.source_kind != catalog::SourceKind::Portable
        {
            return true;
        }
        if within_any(&app.path, &excluded) {
            return false;
        }
        if let Some(index) = volume_for(app, &volumes) {
            return accepted.contains(&index);
        }
        if app.volume_id.is_some() {
            return false;
        }
        app.scan_folder
            .as_deref()
            .is_none_or(|folder| included.contains(&folder_key(folder)))
            && !within_any(&app.path, &invalid_roots)
    };
    document.apps.retain(&keep);
    for source in &mut document.sources {
        source.apps.retain(&keep);
    }
    document
        .filesystem_index
        .directories
        .retain(|path, _| !within_any(path, &invalid_roots) && !within_any(path, &excluded));
    let actual_exclusions =
        serde_json::to_value(&settings.settings.excluded_paths).unwrap_or_default();
    if document.extra.get("scanExclusions") != Some(&actual_exclusions) {
        document.filesystem_index.directories.clear();
    }
    document
        .extra
        .insert("scanExclusions".into(), actual_exclusions);
    document.volumes = volumes
        .into_iter()
        .enumerate()
        .filter_map(|(index, volume)| accepted.contains(&index).then_some(volume))
        .collect();
    for path in &settings.settings.included_paths {
        if let Some(Some(serial)) = settings.volume_bindings.get(&folder_key(path)) {
            if !document
                .volumes
                .iter()
                .any(|volume| same_path(&volume.folder, path))
            {
                document.volumes.push(TrackedVolume {
                    folder: path.clone(),
                    serial: serial.clone(),
                    label: String::new(),
                    filesystem: String::new(),
                    mounted_at: None,
                });
            }
        }
    }
    document.retain_learned_metadata();
    document.app_details =
        catalog::details::retain_cached_details(&document.app_details, &document.apps);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::app_state::cached_app;
    use crate::catalog::scan_settings::ScanSettings;

    #[test]
    fn exclusions_respect_unicode_case_and_folder_boundaries() {
        let mut settings = StoredScanSettings::default();
        settings.settings.excluded_paths = vec![r"C:\Other".into(), r"C:\Öffnen\".into()];
        let mut document = CatalogCache::default();
        for path in [r"c:\öffnen\tool.exe", r"C:\Öffnen2\tool.exe"] {
            let mut app = cached_app("Tool", path);
            app.source_kind = catalog::SourceKind::Portable;
            document.apps.push(app);
        }
        project_cache(&mut document, &settings);
        assert_eq!(document.apps.len(), 1);
        assert_eq!(document.apps[0].path, r"C:\Öffnen2\tool.exe");
    }

    #[test]
    fn legacy_reset_restores_authoritative_scope_from_settings_for_next_scan_and_restart() {
        use crate::catalog::{cache, scan_settings};
        use crate::platform::windows::volumes::{MountedVolume, VolumeIdentity};
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        std::fs::write(
            root.join("scan-settings.json"),
            br#"{"autoScanFixedDrives":false,"includedPaths":["F:\\Tools","R:\\Other"]}"#,
        )
        .unwrap();
        let tracked = |folder: &str, serial: &str| TrackedVolume {
            folder: folder.into(),
            serial: serial.into(),
            label: String::new(),
            filesystem: String::new(),
            mounted_at: Some(folder.into()),
        };
        let old = CatalogCache {
            schema_version: 12,
            generation: 1,
            volumes: vec![
                tracked(r"F:\Tools", "11111111"),
                tracked(r"R:\Other", "33333333"),
            ],
            ..Default::default()
        };
        cache::write_document(root, &old).unwrap();
        scan_settings::preserve_legacy_bindings_before_reset(root, None).unwrap();
        cache::reset(root).unwrap();
        let stored = scan_settings::read_stored(root).unwrap();
        let mounted = |letter, serial| MountedVolume {
            letter,
            identity: VolumeIdentity {
                serial,
                label: String::new(),
                filesystem: String::new(),
            },
        };
        for (mounts, expected) in [
            (vec![mounted('F', 0x11111111)], Some(r"F:\Tools")),
            (
                vec![mounted('F', 0x22222222), mounted('G', 0x11111111)],
                Some(r"G:\Tools"),
            ),
            (vec![mounted('F', 0x22222222)], None),
            (vec![], None),
        ] {
            let mut scanned = cache::read_hydration_document(root).unwrap_or_default();
            project_cache(&mut scanned, &stored);
            let resolution = catalog::volumes::resolve_folders(
                &stored.settings.included_paths,
                &scanned.volumes,
                &mounts,
            );
            assert_eq!(resolution.tracked[0].serial, "11111111");
            assert_eq!(resolution.tracked[0].mounted_at.as_deref(), expected);
            assert_eq!(resolution.tracked[1].serial, "33333333");
            assert!(scanned.apps.is_empty());
            assert!(scanned.filesystem_index.directories.is_empty());
            let state = crate::app_state::AppState::default();
            crate::app_state::remember_catalog(&state, &scanned.apps);
            assert!(state.launch_targets.lock().unwrap().is_empty());
        }
        let removed = ScanSettings {
            included_paths: vec![r"R:\Other".into()],
            ..stored.settings.clone()
        };
        scan_settings::write(root, &removed, |_| None).unwrap();
        scan_settings::write(root, &stored.settings, |_| Some("22222222".into())).unwrap();
        assert_eq!(
            scan_settings::read_stored(root)
                .unwrap()
                .volume_bindings
                .get(r"f:\tools"),
            Some(&Some("22222222".into()))
        );
    }

    #[test]
    fn readded_root_does_not_restore_stale_serial_or_its_records() {
        let mut settings = StoredScanSettings::default();
        settings.settings = ScanSettings {
            included_paths: vec![r"F:\Tools".into(), r"G:\Other".into()],
            ..ScanSettings::default()
        };
        settings.volume_bindings.insert(r"f:\tools".into(), None);
        settings
            .volume_bindings
            .insert(r"g:\other".into(), Some("87654321".into()));
        let mut document = CatalogCache::default();
        for (root, serial) in [(r"F:\Tools", "12345678"), (r"G:\Other", "87654321")] {
            let mut app = cached_app("Tool", &format!(r"{root}\Tool.exe"));
            app.scan_folder = Some(root.into());
            app.volume_id = Some(serial.into());
            document.apps.push(app);
            document.volumes.push(TrackedVolume {
                folder: root.into(),
                serial: serial.into(),
                label: String::new(),
                filesystem: String::new(),
                mounted_at: Some(root.into()),
            });
        }
        project_cache(&mut document, &settings);
        assert_eq!(document.apps.len(), 1);
        assert_eq!(document.apps[0].volume_id.as_deref(), Some("87654321"));
        assert_eq!(document.volumes.len(), 1);
    }
}
