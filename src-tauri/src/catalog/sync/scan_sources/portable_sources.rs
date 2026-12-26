mod offline;
mod provenance;
mod roots;
use offline::{discard_departed_results, retain_offline_apps};
use provenance::{available_folders, inactive_root_exclusions, previous_for_scan};
use roots::{roots_for, stamp_scan_folders};

use super::stage_log;
use crate::catalog::cache::CatalogCache;
use crate::catalog::incremental::{FilesystemIndex, ScanMode, DEFAULT_MAX_DURATION};
use crate::catalog::scan_settings::ScanSettings;
use crate::catalog::sync::health::SourceOutcome;
use crate::catalog::sync::scan_control::StageStop;
use crate::catalog::sync::scan_steps::StepTracker;
use crate::catalog::sync::{portable, SyncRequest};
use crate::catalog::volumes::{resolve_folders, TrackedVolume};
use crate::catalog::{self, AppInfo, ScanProgress};
use std::path::PathBuf;
use std::time::Instant;

pub(super) struct PortableSources {
    pub apps: Option<Vec<AppInfo>>,
    pub filesystem_index: Option<FilesystemIndex>,
    pub volumes: Option<Vec<TrackedVolume>>,
    pub unreachable_folders: usize,
    pub outcome: SourceOutcome,
}

pub(super) fn scan(
    previous: &CatalogCache,
    settings: &ScanSettings,
    request: SyncRequest,
    steam_libraries: Vec<PathBuf>,
    progress: &impl Fn(ScanProgress),
    is_cancelled: &(impl Fn() -> bool + Sync),
    steps: &StepTracker,
) -> PortableSources {
    stage_log::starting("portable");
    steps.mark("portable", "fixed drives");
    let mut fixed_roots = settings
        .auto_scan_fixed_drives
        .then(crate::platform::windows::drives::fixed_drive_roots)
        .unwrap_or_default();
    log::info!(
        "Fixed drives enumerated: {}",
        fixed_roots
            .iter()
            .map(|root| root.display().to_string())
            .collect::<Vec<_>>()
            .join(", ")
    );
    steps.mark("portable", "volume identities");
    let mounted = if settings.included_paths.is_empty() {
        Vec::new()
    } else {
        crate::platform::windows::volumes::mounted_volumes()
    };
    let mut resolution = resolve_folders(&settings.included_paths, &previous.volumes, &mounted);
    let previous_snapshot = previous
        .sources
        .iter()
        .find(|snapshot| snapshot.key.0 == "portable")
        .map(|snapshot| snapshot.apps.as_slice());
    let previous_apps = previous_snapshot.unwrap_or_default();
    let (active_folders, unverified_paths) = available_folders(
        &resolution,
        crate::platform::windows::volumes::is_local_file_path,
    );
    let inactive_roots = inactive_root_exclusions(&resolution, &active_folders, &mut fixed_roots);
    let (scan_previous_apps, previous_index) =
        previous_for_scan(previous, &active_folders, previous_apps);
    let roots = roots_for(
        &active_folders,
        settings.auto_scan_fixed_drives,
        request,
        fixed_roots,
        previous_snapshot.map(|_| scan_previous_apps.as_ref()),
        |path| path.is_dir(),
    );
    log::info!(
        "Portable root coverage: scanned={} retained={} unreachable={} trackedVolumes={} previousSnapshot={} previousRecords={}",
        roots.scanned.len(),
        roots.retained.len(),
        roots.unreachable,
        resolution.tracked.len(),
        previous_snapshot.is_some(),
        previous_apps.len()
    );
    let mut excluded = catalog::default_portable_exclusions();
    excluded.extend(settings.excluded_paths.iter().map(PathBuf::from));
    excluded.extend(steam_libraries);
    excluded.extend(unverified_paths.iter().cloned());
    excluded.extend(inactive_roots);
    let mode = if request == SyncRequest::Force {
        ScanMode::Force
    } else {
        ScanMode::Incremental
    };
    let started_at = Instant::now();
    let mut scan = portable::scan_roots(
        portable::PortableScanInput {
            previous_apps: scan_previous_apps.as_ref(),
            previous_index: previous_index.as_ref(),
            roots: &roots.scanned,
            retained_roots: &roots.retained,
            excluded: &excluded,
            mode,
            max_duration: DEFAULT_MAX_DURATION,
            verify_fingerprints: settings.catalog_portable_fingerprint_v1,
            steps,
        },
        progress,
        is_cancelled,
    );
    let mounted_after = std::sync::OnceLock::new();
    let departed = discard_departed_results(&mut scan, &mut resolution.tracked, |path, serial| {
        crate::catalog::volumes::folder_letter(path).is_some_and(|letter| {
            crate::catalog::volumes::unique_serial_at_letter(
                mounted_after.get_or_init(crate::platform::windows::volumes::mounted_volumes),
                letter,
                serial,
            )
        })
    });
    stamp_scan_folders(&mut scan.apps, &active_folders);
    retain_offline_apps(
        &mut scan.apps,
        previous_apps,
        &resolution.tracked,
        &previous.volumes,
        &settings.excluded_paths,
        &scan.completed_roots,
    );
    let replaced = adopts_results(scan.stop);
    let outcome = SourceOutcome {
        key: "portable",
        stop: scan.stop,
        answered: departed == 0
            && unverified_paths.is_empty()
            && roots.unreachable == 0
            && scan.incomplete_roots == 0,
        replaced,
        records: scan.apps.len(),
        duration: started_at.elapsed(),
    };
    stage_log::finished(&outcome);
    PortableSources {
        apps: replaced.then_some(scan.apps),
        filesystem_index: replaced.then_some(scan.filesystem_index),
        volumes: replaced.then_some(resolution.tracked),
        unreachable_folders: roots
            .unreachable
            .saturating_add(departed)
            .saturating_add(unverified_paths.len()),
        outcome,
    }
}

fn adopts_results(stop: Option<StageStop>) -> bool {
    !matches!(stop, Some(StageStop::Cancelled))
}

#[cfg(test)]
mod tests;
