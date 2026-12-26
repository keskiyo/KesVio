use super::scan::run_coordinated_scan;
use super::watcher::restart_change_watcher;
use crate::app_state::{tracked_volumes, AppState};
use crate::catalog::scan_settings::{self, ScanSettings};
use crate::catalog::sync::SyncRequest;
use crate::catalog::volumes::{folder_letter, unique_serial_at_letter, volume_key, TrackedVolume};
use crate::paths;
use crate::platform::windows::volume_watcher::{self, VolumeChange};
use crate::platform::windows::volumes::{mounted_volumes, MountedVolume, VolumeIdentity};
use serde::Serialize;
use std::sync::Arc;
use tauri::{Emitter, Manager};

pub(crate) const VOLUMES_ARRIVED_EVENT: &str = "volumes://arrived";

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct VolumesArrivedPayload {
    volume_ids: Vec<String>,
}

#[cfg(test)]
pub(crate) fn volumes_arrived_sample() -> VolumesArrivedPayload {
    VolumesArrivedPayload {
        volume_ids: vec!["1a2b3c4d".into()],
    }
}

pub(crate) fn start_volume_watcher(app: tauri::AppHandle) {
    let callback_handle = app.clone();
    let callback = Arc::new(move |change: VolumeChange| {
        let handle = callback_handle.clone();
        tauri::async_runtime::spawn(async move {
            let _ = tauri::async_runtime::spawn_blocking(move || {
                follow_volume_change(&handle, change);
            })
            .await;
        });
    });
    let watcher = volume_watcher::start(callback);
    if watcher.is_some() {
        log::info!("Volume watcher started");
    } else {
        log::warn!("Volume watcher unavailable: removable drives are not tracked");
    }
    let state = app.state::<AppState>();
    if let Ok(mut current) = state.volume_watcher.lock() {
        *current = watcher;
    };
}

fn follow_volume_change(app: &tauri::AppHandle, change: VolumeChange) {
    let _ = app.emit("volumes://changed", ());
    let Ok(app_data_dir) = paths::data_dir(app) else {
        return;
    };
    let Ok(settings) = scan_settings::read(&app_data_dir) else {
        return;
    };
    let tracked = tracked_volumes(app.state::<AppState>().inner());
    let mounted = mounted_volumes();
    let identity_of = |letter: char| {
        mounted
            .iter()
            .find(|volume| volume.letter.eq_ignore_ascii_case(&letter))
            .map(|volume| volume.identity.clone())
    };
    let recovered =
        matches!(change, VolumeChange::Removed(_)) && has_recovered_volume(&tracked, &mounted);
    if !recovered && !concerns_catalog(&settings, &tracked, &change, identity_of) {
        return;
    }
    log::info!("Volume change {change:?} touches a scan folder: refreshing the catalog");
    restart_change_watcher(app.clone());
    let arrived = arrived_tracked_volumes(&tracked, &change, &mounted);
    let result = run_coordinated_scan(app, SyncRequest::Refresh, !arrived.is_empty());
    if arrived.is_empty() {
        return;
    }
    let Ok(Some(commit)) = result else {
        return;
    };
    let mounted = mounted_volumes();
    let state = app.state::<AppState>();
    let (confirmed, settings, generation, ticket) = {
        let _sync = state.lock_sync();
        let Ok(settings) = scan_settings::read_stored(&app_data_dir) else {
            return;
        };
        let Ok(current) = state.tracked_volumes.lock() else {
            return;
        };
        let generation = state
            .published_generation
            .load(std::sync::atomic::Ordering::Acquire);
        let ticket = state
            .watcher_generation
            .load(std::sync::atomic::Ordering::Acquire);
        let confirmed = confirmed_arrivals(
            &arrived,
            &current,
            &change,
            &mounted,
            &settings,
            generation,
            commit.generation,
        );
        (confirmed, settings, generation, ticket)
    };
    if !confirmed.is_empty()
        && scan_settings::read_stored(&app_data_dir).is_ok_and(|latest| latest == settings)
        && state
            .published_generation
            .load(std::sync::atomic::Ordering::Acquire)
            == generation
        && state
            .watcher_generation
            .load(std::sync::atomic::Ordering::Acquire)
            == ticket
    {
        let _ = app.emit(
            VOLUMES_ARRIVED_EVENT,
            VolumesArrivedPayload {
                volume_ids: confirmed,
            },
        );
    }
}

pub(super) fn has_recovered_volume(tracked: &[TrackedVolume], mounted: &[MountedVolume]) -> bool {
    tracked.iter().any(|entry| {
        entry.mounted_at.is_none()
            && mounted
                .iter()
                .any(|volume| unique_serial_at_letter(mounted, volume.letter, &entry.serial))
    })
}

fn arrived_tracked_volumes(
    tracked: &[TrackedVolume],
    change: &VolumeChange,
    mounted: &[MountedVolume],
) -> Vec<String> {
    let VolumeChange::Arrived(letters) = change else {
        return Vec::new();
    };
    let mut arrived: Vec<String> = Vec::new();
    for letter in letters {
        let Some(volume) = mounted
            .iter()
            .find(|volume| volume.letter.eq_ignore_ascii_case(letter))
        else {
            continue;
        };
        let key = volume_key(&volume.identity);
        let is_tracked = tracked
            .iter()
            .any(|entry| entry.serial.eq_ignore_ascii_case(&key));
        if is_tracked && unique_serial_at_letter(mounted, *letter, &key) && !arrived.contains(&key)
        {
            arrived.push(key);
        }
    }
    arrived
}

fn confirmed_arrivals(
    initial: &[String],
    tracked: &[TrackedVolume],
    change: &VolumeChange,
    mounted: &[MountedVolume],
    settings: &scan_settings::StoredScanSettings,
    published_generation: u64,
    scan_generation: u64,
) -> Vec<String> {
    if published_generation < scan_generation {
        return Vec::new();
    }
    let mut current = crate::catalog::cache::CatalogCache {
        volumes: tracked.to_vec(),
        ..Default::default()
    };
    super::folder_scope::project_cache(&mut current, settings);
    current.volumes.retain(|entry| {
        entry
            .mounted_at
            .as_deref()
            .and_then(folder_letter)
            .is_some_and(|letter| {
                change
                    .letters()
                    .iter()
                    .any(|arrived| arrived.eq_ignore_ascii_case(&letter))
            })
    });
    arrived_tracked_volumes(&current.volumes, change, mounted)
        .into_iter()
        .filter(|serial| initial.contains(serial))
        .collect()
}

fn concerns_catalog(
    settings: &ScanSettings,
    tracked: &[TrackedVolume],
    change: &VolumeChange,
    identity_of: impl Fn(char) -> Option<VolumeIdentity>,
) -> bool {
    if touches_scan_folder(settings, change.letters()) {
        return true;
    }
    match change {
        VolumeChange::Arrived(letters) => letters.iter().any(|letter| {
            identity_of(*letter).is_some_and(|identity| {
                let key = volume_key(&identity);
                tracked
                    .iter()
                    .any(|entry| entry.serial.eq_ignore_ascii_case(&key))
            })
        }),
        VolumeChange::Removed(letters) => letters.iter().any(|letter| {
            tracked.iter().any(|entry| {
                entry
                    .mounted_at
                    .as_deref()
                    .and_then(folder_letter)
                    .is_some_and(|mounted| mounted.eq_ignore_ascii_case(letter))
            })
        }),
    }
}

fn touches_scan_folder(settings: &ScanSettings, letters: &[char]) -> bool {
    settings.included_paths.iter().any(|folder| {
        folder_letter(folder).is_some_and(|letter| {
            letters
                .iter()
                .any(|changed| changed.eq_ignore_ascii_case(&letter))
        })
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn settings(included_paths: &[&str]) -> ScanSettings {
        ScanSettings {
            included_paths: included_paths
                .iter()
                .map(|path| (*path).to_owned())
                .collect(),
            ..ScanSettings::default()
        }
    }

    fn tracked(folder: &str, serial: &str, mounted_at: Option<&str>) -> TrackedVolume {
        TrackedVolume {
            folder: folder.into(),
            serial: serial.into(),
            label: "STICK".into(),
            filesystem: "FAT32".into(),
            mounted_at: mounted_at.map(str::to_owned),
        }
    }

    fn identity(serial: u32) -> VolumeIdentity {
        VolumeIdentity {
            serial,
            label: "STICK".into(),
            filesystem: "FAT32".into(),
        }
    }

    #[test]
    fn a_letter_matching_a_scan_folder_triggers_regardless_of_case_or_depth() {
        assert!(touches_scan_folder(&settings(&[r"F:\"]), &['F']));
        assert!(touches_scan_folder(&settings(&[r"f:\"]), &['F']));
        assert!(touches_scan_folder(&settings(&[r"F:\Apps"]), &['E', 'F']));
        assert!(touches_scan_folder(&settings(&[r" F:\ "]), &['F']));
    }

    #[test]
    fn other_letters_and_unrooted_folders_are_ignored() {
        assert!(!touches_scan_folder(&settings(&[r"F:\"]), &['E']));
        assert!(!touches_scan_folder(&settings(&[r"D:\Apps"]), &['F']));
        assert!(!touches_scan_folder(
            &settings(&[r"\\server\share"]),
            &['F']
        ));
        assert!(!touches_scan_folder(&settings(&[]), &['F']));
        assert!(!touches_scan_folder(&settings(&[r"F:\"]), &[]));
    }

    #[test]
    fn an_arriving_letter_that_holds_a_tracked_volume_refreshes_even_at_a_new_letter() {
        let entries = [tracked(r"F:\", "1a2b3c4d", None)];
        let reads = std::cell::Cell::new(0);
        let identity_of = |letter: char| {
            reads.set(reads.get() + 1);
            (letter == 'G').then(|| identity(0x1a2b3c4d))
        };

        assert!(concerns_catalog(
            &settings(&[r"F:\"]),
            &entries,
            &VolumeChange::Arrived(vec!['G']),
            identity_of,
        ));
        assert!(!concerns_catalog(
            &settings(&[r"F:\"]),
            &entries,
            &VolumeChange::Arrived(vec!['H']),
            identity_of,
        ));
        assert!(!concerns_catalog(
            &settings(&[r"F:\"]),
            &[],
            &VolumeChange::Arrived(vec!['G']),
            identity_of,
        ));
        assert!(reads.get() >= 2);
    }

    fn mounted(letter: char, serial: u32) -> MountedVolume {
        MountedVolume {
            letter,
            identity: identity(serial),
        }
    }

    #[test]
    fn final_arrival_rejects_removed_rebound_and_uncommitted_roots() {
        let captured = [tracked(r"F:\Tools", "1a2b3c4d", Some(r"G:\Tools"))];
        let proposed = vec!["1a2b3c4d".to_string()];
        let change = VolumeChange::Arrived(vec!['G']);
        let current = [mounted('G', 0x1a2b3c4d)];
        let mut stored = scan_settings::StoredScanSettings::default();
        assert!(
            confirmed_arrivals(&proposed, &captured, &change, &current, &stored, 7, 7).is_empty()
        );
        stored.settings = settings(&[r"F:\Tools"]);
        stored
            .volume_bindings
            .insert(r"f:\tools".into(), Some("22222222".into()));
        assert!(
            confirmed_arrivals(&proposed, &captured, &change, &current, &stored, 7, 7).is_empty()
        );
        stored
            .volume_bindings
            .insert(r"f:\tools".into(), Some("1a2b3c4d".into()));
        assert!(
            confirmed_arrivals(&proposed, &captured, &change, &current, &stored, 6, 7).is_empty()
        );
        assert_eq!(
            confirmed_arrivals(&proposed, &captured, &change, &current, &stored, 7, 7),
            proposed
        );
        let offline = [tracked(r"F:\Tools", "1a2b3c4d", None)];
        assert!(
            confirmed_arrivals(&proposed, &offline, &change, &current, &stored, 8, 7).is_empty()
        );
    }

    #[test]
    fn duplicate_serial_arrival_does_not_trigger_scenario() {
        let entries = [tracked(r"F:\Tools", "1a2b3c4d", None)];
        let clones = [mounted('G', 0x1a2b3c4d), mounted('H', 0x1a2b3c4d)];
        assert!(
            arrived_tracked_volumes(&entries, &VolumeChange::Arrived(vec!['G', 'H']), &clones)
                .is_empty()
        );
        assert!(
            arrived_tracked_volumes(&entries, &VolumeChange::Arrived(vec!['G']), &clones)
                .is_empty()
        );
        assert!(!has_recovered_volume(&entries, &clones));
        assert!(has_recovered_volume(&entries, &clones[..1]));
        assert!(!has_recovered_volume(&entries, &[]));
    }

    #[test]
    fn only_tracked_volumes_that_arrived_are_announced_once_each() {
        let entries = [tracked(r"F:\", "1a2b3c4d", None)];
        let current = [mounted('G', 0x1a2b3c4d), mounted('K', 0x99999999)];
        assert_eq!(
            arrived_tracked_volumes(
                &entries,
                &VolumeChange::Arrived(vec!['G', 'g', 'K', 'Z']),
                &current
            ),
            vec!["1a2b3c4d".to_string()]
        );
        assert!(
            arrived_tracked_volumes(&entries, &VolumeChange::Removed(vec!['G']), &current)
                .is_empty()
        );
        assert!(
            arrived_tracked_volumes(&[], &VolumeChange::Arrived(vec!['G']), &current).is_empty()
        );
    }

    #[test]
    fn the_arrival_payload_names_volume_ids_only() {
        assert_eq!(
            serde_json::to_value(volumes_arrived_sample()).unwrap(),
            serde_json::json!({ "volumeIds": ["1a2b3c4d"] })
        );
    }

    #[test]
    fn a_configured_letter_refreshes_without_reading_any_identity() {
        let identity_of = |_: char| -> Option<VolumeIdentity> { panic!("no identity is read") };

        assert!(concerns_catalog(
            &settings(&[r"F:\"]),
            &[],
            &VolumeChange::Arrived(vec!['F']),
            identity_of,
        ));
    }

    #[test]
    fn a_removed_letter_where_a_tracked_volume_was_mounted_refreshes() {
        let entries = [tracked(r"F:\", "1a2b3c4d", Some(r"G:\"))];
        let identity_of = |_: char| -> Option<VolumeIdentity> { None };

        assert!(concerns_catalog(
            &settings(&[r"F:\"]),
            &entries,
            &VolumeChange::Removed(vec!['g']),
            identity_of,
        ));
        assert!(!concerns_catalog(
            &settings(&[r"F:\"]),
            &entries,
            &VolumeChange::Removed(vec!['H']),
            identity_of,
        ));
        assert!(!concerns_catalog(
            &settings(&[r"F:\"]),
            &[tracked(r"F:\", "1a2b3c4d", None)],
            &VolumeChange::Removed(vec!['G']),
            identity_of,
        ));
    }
}
