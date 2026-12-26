use crate::catalog::cache::CatalogCache;
use crate::catalog::incremental::FilesystemIndex;
use crate::catalog::scan_settings::folder_key;
use crate::catalog::volumes::{FolderResolution, ResolvedFolder};
use crate::catalog::{self, AppInfo};
use std::borrow::Cow;
use std::path::{Path, PathBuf};

pub(super) fn available_folders(
    resolution: &FolderResolution,
    is_local: impl Fn(&Path) -> bool,
) -> (Vec<ResolvedFolder>, Vec<PathBuf>) {
    let unverified_paths = resolution
        .folders
        .iter()
        .filter(|folder| folder.volume.is_none() && is_local(Path::new(&folder.path)))
        .map(|folder| PathBuf::from(&folder.path))
        .collect::<Vec<_>>();
    let active = resolution
        .folders
        .iter()
        .filter(|folder| {
            !unverified_paths.iter().any(|path| {
                path.as_os_str()
                    .eq_ignore_ascii_case(std::ffi::OsStr::new(&folder.path))
            }) && !resolution.tracked.iter().any(|tracked| {
                folder_key(&tracked.folder) == folder_key(&folder.configured)
                    && tracked.mounted_at.is_none()
            })
        })
        .cloned()
        .collect();
    (active, unverified_paths)
}

pub(super) fn inactive_root_exclusions(
    resolution: &FolderResolution,
    active: &[ResolvedFolder],
    fixed_roots: &mut Vec<PathBuf>,
) -> Vec<PathBuf> {
    let mut excluded = Vec::new();
    for tracked in &resolution.tracked {
        if tracked
            .mounted_at
            .as_deref()
            .is_some_and(|path| folder_key(path) == folder_key(&tracked.folder))
        {
            continue;
        }
        let blocked = tracked.folder.to_lowercase();
        let overlaps = |folder: &ResolvedFolder| {
            let path = folder.path.to_lowercase();
            catalog::path_is_within(&path, &blocked) || catalog::path_is_within(&blocked, &path)
        };
        if active.iter().any(overlaps) {
            if active.iter().any(|folder| {
                let path = folder.path.to_lowercase();
                catalog::path_is_within(&path, &blocked)
                    && folder_key(&path) != folder_key(&blocked)
            }) && !active
                .iter()
                .any(|folder| catalog::path_is_within(&blocked, &folder.path.to_lowercase()))
            {
                fixed_roots.retain(|root| {
                    !catalog::path_is_within(&blocked, &root.to_string_lossy().to_lowercase())
                });
            }
        } else {
            excluded.push(PathBuf::from(&tracked.folder));
        }
    }
    excluded
}

pub(super) fn previous_for_scan<'a>(
    previous: &'a CatalogCache,
    active: &[ResolvedFolder],
    previous_apps: &'a [AppInfo],
) -> (Cow<'a, [AppInfo]>, Cow<'a, FilesystemIndex>) {
    let active_matches = |path: &str, serial: Option<&str>| {
        active.iter().any(|folder| {
            (match (folder.volume.as_deref(), serial) {
                (Some(left), Some(right)) => left.eq_ignore_ascii_case(right),
                (None, None) => true,
                _ => false,
            }) && catalog::path_is_within(&path.to_lowercase(), &folder.path.to_lowercase())
        })
    };
    let mut changed = active
        .iter()
        .filter(|folder| {
            folder.volume.is_some()
                && !previous.volumes.iter().any(|old| {
                    folder_key(&old.folder) == folder_key(&folder.configured)
                        && folder
                            .volume
                            .as_deref()
                            .is_some_and(|serial| old.serial.eq_ignore_ascii_case(serial))
                        && old.mounted_at.as_deref().map_or_else(
                            || folder_key(&folder.configured) == folder_key(&folder.path),
                            |path| folder_key(path) == folder_key(&folder.path),
                        )
                })
        })
        .map(|folder| folder.path.to_lowercase())
        .collect::<Vec<_>>();
    changed.extend(previous.volumes.iter().filter_map(|old| {
        let path = old.mounted_at.as_deref()?;
        (!active_matches(path, Some(&old.serial))).then(|| path.to_lowercase())
    }));
    let compatible = |path: &str| {
        !changed
            .iter()
            .any(|root| catalog::path_is_within(&path.to_lowercase(), root))
    };
    let compatible_app = |app: &AppInfo| {
        if app.volume_id.is_some() || app.scan_folder.is_some() {
            active_matches(&app.path, app.volume_id.as_deref())
        } else {
            compatible(&app.path)
        }
    };
    let apps = if previous_apps.iter().all(compatible_app) {
        Cow::Borrowed(previous_apps)
    } else {
        Cow::Owned(
            previous_apps
                .iter()
                .filter(|app| compatible_app(app))
                .cloned()
                .collect::<Vec<_>>(),
        )
    };
    let index = if changed.is_empty() {
        Cow::Borrowed(&previous.filesystem_index)
    } else {
        let mut index = previous.filesystem_index.clone();
        index.directories.retain(|path, _| compatible(path));
        Cow::Owned(index)
    };
    (apps, index)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::app_state::cached_app;
    use crate::catalog::incremental::DirectoryRecord;
    use crate::catalog::volumes::TrackedVolume;

    #[test]
    fn foreign_replaced_scope_cannot_reuse_old_apps_or_index() {
        let mut previous = CatalogCache::default();
        for (root, serial) in [(r"F:\Tools", "12345678"), (r"G:\Tools", "87654321")] {
            let mut app = cached_app("Tool", &format!(r"{root}\Tool.exe"));
            app.scan_folder = Some(root.into());
            app.volume_id = Some(serial.into());
            previous.filesystem_index.directories.insert(
                root.into(),
                DirectoryRecord {
                    modified_nanos: 0,
                    child_directories: vec![],
                    apps: vec![app.clone()],
                    executables: Default::default(),
                },
            );
            previous.apps.push(app);
            previous.volumes.push(TrackedVolume {
                folder: root.into(),
                serial: serial.into(),
                label: String::new(),
                filesystem: String::new(),
                mounted_at: Some(root.into()),
            });
        }
        let active = [
            ResolvedFolder {
                configured: r"F:\".into(),
                path: r"F:\".into(),
                volume: Some("ABCDEF12".into()),
            },
            ResolvedFolder {
                configured: r"G:\Tools".into(),
                path: r"G:\Tools".into(),
                volume: Some("87654321".into()),
            },
        ];
        let (apps, index) = previous_for_scan(&previous, &active, &previous.apps);
        assert_eq!(apps.len(), 1);
        assert_eq!(apps[0].volume_id.as_deref(), Some("87654321"));
        assert_eq!(index.directories.len(), 1);
    }

    #[test]
    fn a_reconnected_same_serial_can_keep_its_last_partial_snapshot() {
        let mut app = cached_app("Tool", r"F:\Tools\Tool.exe");
        app.volume_id = Some("12345678".into());
        app.scan_folder = Some(r"F:\Tools".into());
        let previous = CatalogCache {
            apps: vec![app],
            volumes: vec![TrackedVolume {
                folder: r"F:\Tools".into(),
                serial: "12345678".into(),
                label: String::new(),
                filesystem: String::new(),
                mounted_at: None,
            }],
            ..CatalogCache::default()
        };
        let active = [ResolvedFolder {
            configured: r"F:\Tools".into(),
            path: r"F:\Tools".into(),
            volume: Some("12345678".into()),
        }];
        let (apps, _) = previous_for_scan(&previous, &active, &previous.apps);
        assert_eq!(apps.len(), 1);
    }

    #[test]
    fn local_identity_failure_never_adopts_unverified_folder() {
        let resolution = FolderResolution {
            folders: vec![ResolvedFolder {
                configured: r"F:\Tools".into(),
                path: r"F:\Tools".into(),
                volume: None,
            }],
            tracked: vec![],
        };
        let (active, unverified) = available_folders(&resolution, |_| true);
        assert!(active.is_empty());
        assert_eq!(unverified, vec![PathBuf::from(r"F:\Tools")]);
    }

    #[test]
    fn remapped_volume_old_physical_prefix_is_not_retained_as_fixed_foreign_drive() {
        let mut a = cached_app("A", r"F:\Tools\A.exe");
        a.scan_folder = Some(r"F:\Tools".into());
        a.volume_id = Some("12345678".into());
        let mut previous = CatalogCache {
            apps: vec![a.clone()],
            volumes: vec![TrackedVolume {
                folder: r"F:\Tools".into(),
                serial: "12345678".into(),
                label: String::new(),
                filesystem: String::new(),
                mounted_at: Some(r"F:\Tools".into()),
            }],
            ..Default::default()
        };
        previous.filesystem_index.directories.insert(
            r"F:\Tools".into(),
            DirectoryRecord {
                modified_nanos: 0,
                child_directories: vec![],
                apps: vec![a],
                executables: Default::default(),
            },
        );
        let active = [ResolvedFolder {
            configured: r"F:\Tools".into(),
            path: r"G:\Tools".into(),
            volume: Some("12345678".into()),
        }];
        let (apps, index) = previous_for_scan(&previous, &active, &previous.apps);
        assert!(apps.is_empty());
        assert!(index.directories.is_empty());
    }

    #[test]
    fn relocated_explicit_folder_wins_over_overlapping_offline_scope() {
        let active = vec![ResolvedFolder {
            configured: r"F:\Tools".into(),
            path: r"G:\Tools".into(),
            volume: Some("12345678".into()),
        }];
        let resolution = FolderResolution {
            folders: active.clone(),
            tracked: vec![
                TrackedVolume {
                    folder: r"F:\Tools".into(),
                    serial: "12345678".into(),
                    label: String::new(),
                    filesystem: String::new(),
                    mounted_at: Some(r"G:\Tools".into()),
                },
                TrackedVolume {
                    folder: r"G:\".into(),
                    serial: "87654321".into(),
                    label: String::new(),
                    filesystem: String::new(),
                    mounted_at: None,
                },
            ],
        };
        let mut fixed = vec![
            PathBuf::from(r"F:\"),
            PathBuf::from(r"G:\"),
            PathBuf::from(r"C:\"),
        ];
        let excluded = inactive_root_exclusions(&resolution, &active, &mut fixed);
        assert!(excluded.contains(&PathBuf::from(r"F:\Tools")));
        assert!(!excluded.contains(&PathBuf::from(r"G:\")));
        assert!(!fixed.contains(&PathBuf::from(r"G:\")));
        assert!(fixed.contains(&PathBuf::from(r"C:\")));
    }
}
