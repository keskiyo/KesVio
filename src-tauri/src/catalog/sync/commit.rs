use super::document::load_sanitized_document;
use super::scan::ScanCommit;
use crate::app_state::{cached_details_for_catalog, remember_catalog, remember_volumes, AppState};
use crate::catalog::cache;
use crate::catalog::scan_coordinator::ScanJob;
use crate::catalog::sync::compute_delta;
use crate::catalog::{self, AppInfo};
use crate::error::AppError;
use tauri::{Emitter, Manager};

pub(super) struct ScanOutcome {
    pub(super) apps: Vec<AppInfo>,
    pub(super) generation: u64,
    pub(super) diagnostics: Option<crate::catalog::cache::CatalogDiagnostics>,
    pub(super) delta: crate::catalog::sync::CatalogDelta,
}

pub(super) fn write_catalog_under_lock(
    app: &tauri::AppHandle,
    job: &ScanJob<ScanCommit>,
) -> Result<ScanOutcome, AppError> {
    let _operation = crate::diagnostics::Operation::start("catalog persistence transaction");
    let watchdog = super::scan_steps::ScanWatchdog::start();
    let steps = watchdog.tracker();
    let state = app.state::<AppState>();
    steps.mark("commit", "waiting for synchronization lock");
    let _guard = state.lock_sync();
    steps.mark("commit", "synchronization lock acquired");
    steps.mark("commit", "resolving data directory");
    let app_data_dir = crate::paths::data_dir(app)
        .map_err(|error| format!("Could not open the application data folder: {error}"))?;
    steps.mark("commit", "loading previous document");
    if cache::has_newer_schema(&app_data_dir) {
        return Err(AppError::Other(
            "Catalog cache contains a newer schema; update is blocked to preserve it".into(),
        ));
    }
    let stored = catalog::scan_settings::read_stored(&app_data_dir)
        .map_err(|error| AppError::SaveScanSettings(error.to_string()))?;
    let mut previous = load_sanitized_document(&app_data_dir).unwrap_or_default();
    let recovery_ids = if previous.generation
        < state
            .published_generation
            .load(std::sync::atomic::Ordering::Acquire)
    {
        Some(
            state
                .catalog_ids
                .lock()
                .map_err(|_| AppError::Other("Catalog publication state unavailable".into()))?
                .clone(),
        )
    } else {
        None
    };
    state.catalog_generation.observe(previous.generation);
    log::info!(
        "Catalog persistence: previous generation={} records={}",
        previous.generation,
        previous.apps.len()
    );
    steps.mark("commit", "loading scan settings");

    let previous_published = previously_published_apps(&previous);

    super::folder_scope::project_cache(&mut previous, &stored);
    let settings = &stored.settings;
    let mut document = catalog::sync::synchronize(
        &previous,
        settings,
        job.request,
        |progress| {
            let _ = app.emit("scan://progress", progress);
        },
        || job.cancelled.load(std::sync::atomic::Ordering::Relaxed),
        &steps,
    );
    if job.cancelled.load(std::sync::atomic::Ordering::Relaxed) {
        log::warn!("Catalog persistence: scan cancelled before commit");
        return Err(AppError::ScanCancelled);
    }
    steps.mark("commit", "merging cached details");
    document.app_details =
        cached_details_for_catalog(state.inner(), &document.apps, document.app_details);
    document.generation = state
        .catalog_generation
        .next(previous.generation)
        .ok_or_else(|| "Catalog generation exhausted".to_owned())?;
    log::info!(
        "Catalog persistence: writing document generation={} records={}",
        document.generation,
        document.apps.len()
    );
    steps.mark("commit", "writing document");
    catalog::scan_settings::learn_bindings(&app_data_dir, &stored, &document.volumes)
        .map_err(|error| AppError::SaveScanSettings(error.to_string()))?;
    if !cache::write_document_checked(&app_data_dir, &document)
        .map_err(|error| format!("Could not save the application cache: {error}"))?
    {
        return Err(AppError::Other(
            "Catalog cache contains a newer schema; update is blocked to preserve it".into(),
        ));
    }
    steps.mark("commit", "computing delta");
    document.apply_learned_metadata();
    let delta = recovery_ids.map_or_else(
        || {
            published_delta(
                state.inner(),
                document.generation,
                &previous_published,
                &document.apps,
            )
        },
        |ids| super::delta::recovery_delta(document.generation, &ids, &document.apps),
    );
    steps.mark("commit", "document saved, updating in-memory catalog");
    remember_catalog(state.inner(), &document.apps);
    remember_volumes(state.inner(), &document.volumes);
    state
        .published_generation
        .store(document.generation, std::sync::atomic::Ordering::Release);
    if matches!(job.request, super::SyncRequest::Force)
        && !job.cancelled.load(std::sync::atomic::Ordering::Relaxed)
        && document.diagnostics.as_ref().is_some_and(|report| {
            report.unreachable_folders == 0
                && !report.sources.is_empty()
                && report
                    .sources
                    .iter()
                    .all(|source| source.state == catalog::source::SourceHealthState::Fresh)
        })
        && !cache::has_newer_schema(&app_data_dir)
    {
        steps.mark("commit", "pruning icon cache");
        let live_ids = document
            .apps
            .iter()
            .chain(&previous.apps)
            .map(catalog::icon_cache::app_cache_id)
            .collect::<Vec<_>>();
        catalog::icon_cache::retain_only(&app_data_dir, &live_ids);
    }
    steps.mark("commit", "pruning logs");
    prune_expired_logs(app);
    log::info!(
        "Catalog persistence: committed generation={}",
        document.generation
    );
    Ok(ScanOutcome {
        apps: document.apps,
        generation: document.generation,
        diagnostics: document.diagnostics,
        delta,
    })
}

fn previously_published_apps(previous: &cache::CatalogCache) -> Vec<AppInfo> {
    let mut published = previous.apps.clone();
    for app in &mut published {
        if let Some(metadata) = previous.learned_metadata.get(&app.id) {
            metadata.apply_at_fingerprint(app, None);
        }
    }
    published
}

fn prune_expired_logs(app: &tauri::AppHandle) {
    let Ok(log_dir) = crate::paths::log_dir(app) else {
        return;
    };
    crate::diagnostics::prune_expired_logs(
        &log_dir,
        std::time::SystemTime::now(),
        crate::diagnostics::MAX_LOG_AGE,
    );
}

fn published_delta(
    state: &AppState,
    generation: u64,
    previous: &[AppInfo],
    current: &[AppInfo],
) -> crate::catalog::sync::CatalogDelta {
    let mut delta = compute_delta(generation, previous, current);
    if let Ok(availability) = state.published_availability.lock() {
        if availability.is_empty() {
            return delta;
        }
        let existing = delta
            .upserted
            .iter()
            .map(|app| app.id.as_str())
            .collect::<std::collections::HashSet<_>>();
        let mut observed_changes = current
            .iter()
            .filter(|app| {
                !existing.contains(app.id.as_str())
                    && availability
                        .get(&app.id)
                        .is_some_and(|published| *published != app.target_availability)
            })
            .cloned()
            .collect::<Vec<_>>();
        drop(availability);
        if !observed_changes.is_empty() {
            delta.summary.updated += observed_changes.len();
            delta.upserted.append(&mut observed_changes);
            delta.upserted.sort_by(|left, right| left.id.cmp(&right.id));
        }
    }
    delta
}

#[cfg(test)]
mod availability_tests {
    use super::*;
    use crate::app_state::cached_app;

    #[test]
    fn published_changes_merge_in_id_order_without_counting_a_changed_app_twice() {
        let state = AppState::default();
        let mut first = cached_app("First", "a");
        first.volume_id = Some("12345678".into());
        let mut last = cached_app("Last", "z");
        last.volume_id = first.volume_id.clone();
        remember_catalog(&state, &[first.clone(), last.clone()]);
        first.target_availability = Some("target.present".into());
        last.target_availability = first.target_availability.clone();
        let previous = [first.clone(), last.clone(), cached_app("Removed", "b")];
        last.version = Some("2".into());
        let middle = cached_app("Added", "m");
        let current = [last.clone(), middle.clone(), first.clone()];
        let delta = published_delta(&state, 3, &previous, &current);
        assert_eq!(delta.upserted, vec![first, middle, last]);
        assert_eq!(delta.removed_ids, vec!["b"]);
        assert_eq!(delta.summary.added, 1);
        assert_eq!(delta.summary.updated, 2);
        assert_eq!(delta.summary.removed, 1);
    }

    #[test]
    fn delta_tracks_detach_and_return_against_the_published_snapshot() {
        let state = AppState::default();
        let mut online = cached_app("Editor", r"F:\Apps\Editor.exe");
        online.volume_id = Some("12345678".into());
        online.target_availability = Some("target.present".into());
        let mut offline = online.clone();
        offline.target_availability = Some("target.unverifiable.unmounted_volume".into());
        remember_catalog(&state, &[online.clone()]);
        let detached = published_delta(&state, 1, &[online.clone()], &[offline.clone()]);
        assert_eq!(detached.upserted, vec![offline.clone()]);
        remember_catalog(&state, &[offline.clone()]);
        let returned = published_delta(&state, 2, &[online.clone()], &[online.clone()]);
        assert_eq!(returned.upserted, vec![online]);
    }
    #[test]
    fn delta_uses_published_availability_when_disk_already_matches_scan() {
        let state = AppState::default();
        let mut online = cached_app("Editor", r"F:\Apps\Editor.exe");
        online.volume_id = Some("12345678".into());
        online.target_availability = Some("target.present".into());
        let mut offline = online.clone();
        offline.target_availability = Some("target.unverifiable.unmounted_volume".into());
        remember_catalog(&state, &[online.clone()]);
        let detach = published_delta(&state, 1, &[offline.clone()], &[offline.clone()]);
        assert_eq!(detach.upserted, vec![offline.clone()]);
        assert_eq!(detach.summary.updated, 1);
        remember_catalog(&state, &[offline]);
        let reconnect = published_delta(&state, 2, &[online.clone()], &[online.clone()]);
        assert_eq!(reconnect.upserted, vec![online]);
        assert_eq!(reconnect.summary.updated, 1);
    }
    #[test]
    fn regression_changed_file_clears_previously_published_learned_fields_in_delta() {
        let directory = tempfile::tempdir().unwrap();
        let executable = directory.path().join("Editor.exe");
        std::fs::write(&executable, b"old").unwrap();
        let app = cached_app("Editor", &executable.to_string_lossy());
        let fingerprint =
            catalog::hydration::verified_target_fingerprint(&app).expect("fixture fingerprint");
        let learned = cache::LearnedAppMetadata::from_patch(
            &app,
            catalog::hydration::AppHydrationPatch {
                id: app.id.clone(),
                version: Some("1.0".into()),
                ..Default::default()
            },
            Some(fingerprint),
        )
        .unwrap();
        let previous = cache::CatalogCache {
            apps: vec![app.clone()],
            learned_metadata: [(app.id.clone(), learned)].into_iter().collect(),
            ..Default::default()
        };
        std::fs::write(executable, b"new executable").unwrap();
        let baseline = previously_published_apps(&previous);
        let delta = compute_delta(2, &baseline, &[app]);
        assert_eq!(baseline[0].version.as_deref(), Some("1.0"));
        assert_eq!(delta.upserted.len(), 1);
        assert!(delta.upserted[0].version.is_none());
    }
}
