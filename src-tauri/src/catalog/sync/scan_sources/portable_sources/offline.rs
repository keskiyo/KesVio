use crate::catalog::scan_settings::folder_key;
use crate::catalog::volumes::TrackedVolume;
use crate::catalog::{self, AppInfo};
use std::path::PathBuf;

pub(super) fn discard_departed_results(
    scan: &mut crate::catalog::sync::portable::PortableScanResult,
    tracked: &mut [TrackedVolume],
    is_current: impl Fn(&str, &str) -> bool,
) -> usize {
    let mut departed = Vec::new();
    for volume in tracked {
        if volume
            .mounted_at
            .as_deref()
            .is_some_and(|path| !is_current(path, &volume.serial))
        {
            if let Some(path) = volume.mounted_at.take() {
                departed.push(path.to_lowercase());
            }
        }
    }
    let valid = |path: &str| {
        !departed
            .iter()
            .any(|root| catalog::path_is_within(&path.to_lowercase(), root))
    };
    scan.apps.retain(|app| valid(&app.path));
    scan.filesystem_index
        .directories
        .retain(|path, _| valid(path));
    departed.len()
}

pub(super) fn retain_offline_apps(
    apps: &mut Vec<AppInfo>,
    previous: &[AppInfo],
    tracked: &[TrackedVolume],
    previous_volumes: &[TrackedVolume],
    excluded: &[String],
    completed_roots: &[PathBuf],
) {
    let mut offline_apps = Vec::new();
    let seen_paths = apps
        .iter()
        .filter_map(|app| {
            let serial = app.volume_id.as_deref()?;
            Some((serial.to_ascii_lowercase(), normalized_path(&app.path)))
        })
        .collect::<std::collections::HashSet<_>>();
    for app in previous {
        if excluded
            .iter()
            .any(|path| catalog::path_is_within(&app.path.to_lowercase(), &path.to_lowercase()))
        {
            continue;
        }
        let Some(volume) = tracked.iter().find(|volume| {
            app.volume_id
                .as_deref()
                .is_some_and(|id| id.eq_ignore_ascii_case(&volume.serial))
                && app.scan_folder.as_deref().is_some_and(|folder| {
                    crate::catalog::scan_settings::folder_key(folder)
                        == crate::catalog::scan_settings::folder_key(&volume.folder)
                        || previous_volumes.iter().any(|old| {
                            crate::catalog::scan_settings::folder_key(&old.folder)
                                == crate::catalog::scan_settings::folder_key(&volume.folder)
                                && old.mounted_at.as_deref().is_some_and(|mounted| {
                                    crate::catalog::scan_settings::folder_key(mounted)
                                        == crate::catalog::scan_settings::folder_key(folder)
                                })
                        })
                })
        }) else {
            continue;
        };
        if let Some(mounted) = volume.mounted_at.as_deref() {
            let Some(current_path) = remapped_path(&app.path, mounted) else {
                continue;
            };
            // Only unseen records on the same proven volume survive incomplete coverage.
            if completed_roots.iter().any(|root| {
                catalog::path_is_within(&current_path, &normalized_path(&root.to_string_lossy()))
            }) || excluded
                .iter()
                .any(|root| catalog::path_is_within(&current_path, &normalized_path(root)))
                || seen_paths.contains(&(volume.serial.to_ascii_lowercase(), current_path))
            {
                continue;
            }
        }
        let mut offline = app.clone();
        offline.scan_folder = Some(volume.folder.clone());
        offline.target_availability = Some("target.unverifiable.unmounted_volume".into());
        offline_apps.push(offline);
    }
    let offline_ids = offline_apps
        .iter()
        .map(|app| (app.id.as_str(), app.volume_id.as_deref()))
        .collect::<std::collections::HashSet<_>>();
    apps.retain(|app| !offline_ids.contains(&(app.id.as_str(), app.volume_id.as_deref())));
    apps.extend(offline_apps);
}

fn remapped_path(path: &str, mounted: &str) -> Option<String> {
    let path = normalized_path(path);
    let mounted = normalized_path(mounted);
    let old_letter = crate::catalog::volumes::folder_letter(&path)?;
    let new_letter = crate::catalog::volumes::folder_letter(&mounted)?;
    if old_letter.eq_ignore_ascii_case(&new_letter) {
        return None;
    }
    let target = format!("{new_letter}:{}", path.get(2..)?);
    catalog::path_is_within(&target, &mounted).then_some(target)
}

fn normalized_path(path: &str) -> String {
    folder_key(path.trim().strip_prefix(r"\\?\").unwrap_or(path))
}
