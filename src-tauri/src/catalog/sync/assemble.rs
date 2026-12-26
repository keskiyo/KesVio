use crate::catalog::cache::{CatalogCache, CatalogDiagnostics};
use crate::catalog::scan_settings::ScanSettings;
use crate::catalog::source::{apply_health, merge_sources};
use crate::catalog::sync::delta::compute_delta;
use crate::catalog::sync::health::{seconds_since_epoch, source_health};
use crate::catalog::sync::scan_sources::SourceScan;
use crate::catalog::sync::scan_steps::StepTracker;
use crate::catalog::sync::SyncRequest;
use crate::catalog::{self, AppInfo};
use std::collections::BTreeMap;
use std::time::Instant;

const ASSEMBLE: &str = "assemble";

pub(super) fn assemble(
    previous: &CatalogCache,
    scan: SourceScan,
    settings: &ScanSettings,
    request: SyncRequest,
    started_at: Instant,
    attempted_at: u64,
    steps: &StepTracker,
) -> CatalogCache {
    steps.mark(ASSEMBLE, "source health");
    let health = scan
        .outcomes
        .into_iter()
        .map(|outcome| source_health(&previous.sources, outcome, attempted_at))
        .collect::<Vec<_>>();
    steps.mark(ASSEMBLE, "merge sources");
    let merged = merge_sources(previous.sources.clone(), scan.updates);
    let mut sources = merged.sources;
    let unreachable_folders = if health.iter().any(|entry| entry.key.0 == "portable") {
        scan.unreachable_folders
    } else {
        previous
            .diagnostics
            .as_ref()
            .map_or(0, |report| report.unreachable_folders)
    };
    apply_health(&mut sources, health);

    let mut apps = merged.apps;
    steps.mark(ASSEMBLE, "target availability");
    if apps.iter().any(|app| app.volume_id.is_some()) {
        super::document::refresh_cached_volume_availability(
            &mut apps,
            &crate::platform::windows::volumes::mounted_volumes(),
        );
    }
    let target_availability = catalog::retain_present_targets(&mut apps, settings);
    prefer_current_targets(&mut apps);
    if let Some(metadata) = &scan.registry_metadata {
        steps.mark(ASSEMBLE, "registry metadata");
        catalog::attach_registry_metadata(&mut apps, metadata);
    }
    steps.mark(ASSEMBLE, "sanitize and deduplicate");
    apps = catalog::sanitize_reported(apps);
    let mut legacy_preference_migrations = previous.legacy_preference_migrations.clone();
    super::identity_migration::attach(&previous.apps, &mut apps, &mut legacy_preference_migrations);
    steps.mark(ASSEMBLE, "learned metadata");
    let learned_metadata = if request == SyncRequest::Force {
        BTreeMap::new()
    } else {
        super::carry_over::carry_hydrated_metadata(&apps, previous)
    };
    steps.mark(ASSEMBLE, "console applications");
    catalog::demote_console_applications(&mut apps);
    steps.mark(ASSEMBLE, "category reasons");
    catalog::attach_category_reasons(&mut apps);
    steps.mark(ASSEMBLE, "close risk");
    catalog::attach_close_risk(&mut apps);
    for app in &mut apps {
        app.icon_base64 = None;
    }

    steps.mark(ASSEMBLE, "catalog delta");
    let completed_at = seconds_since_epoch();
    let delta = compute_delta(previous.generation.saturating_add(1), &previous.apps, &apps);
    let diagnostics = CatalogDiagnostics {
        completed_at,
        duration_ms: started_at
            .elapsed()
            .as_millis()
            .try_into()
            .unwrap_or(u64::MAX),
        mode: request.label().into(),
        total_apps: apps.len(),
        source_counts: counted(&apps, |app| format!("{:?}", app.source_kind)),
        visibility_counts: counted(&apps, |app| format!("{:?}", app.visibility_class)),
        added: delta.summary.added,
        removed: delta.summary.removed,
        updated: delta.summary.updated,
        sources: sources
            .iter()
            .filter_map(|source| source.health.clone())
            .collect(),
        target_availability,
        unreachable_folders,
    };
    log::info!(
        "Scan finished: mode={} {}ms apps={} added={} updated={} removed={} sources={:?}",
        diagnostics.mode,
        diagnostics.duration_ms,
        diagnostics.total_apps,
        diagnostics.added,
        diagnostics.updated,
        diagnostics.removed,
        diagnostics.source_counts
    );
    steps.mark(ASSEMBLE, "cached details");
    let app_details = catalog::details::retain_cached_details(&previous.app_details, &apps);

    CatalogCache {
        schema_version: crate::catalog::cache::CACHE_SCHEMA_VERSION,
        generation: previous.generation.saturating_add(1),
        apps,
        sources,
        filesystem_index: scan
            .filesystem_index
            .unwrap_or_else(|| previous.filesystem_index.clone()),
        last_successful_sync: Some(completed_at),
        diagnostics: Some(diagnostics),
        app_details,
        volumes: scan.volumes.unwrap_or_else(|| previous.volumes.clone()),
        learned_metadata,
        legacy_preference_migrations,
        extra: previous.extra.clone(),
    }
}

fn prefer_current_targets(apps: &mut Vec<AppInfo>) {
    fn offline(app: &AppInfo) -> bool {
        app.volume_id.is_some()
            && app.target_availability.as_deref() == Some("target.unverifiable.unmounted_volume")
    }
    fn paths(app: &AppInfo) -> impl Iterator<Item = String> + '_ {
        std::iter::once(app.path.as_str())
            .chain(app.resolved_path.as_deref())
            .map(catalog::dedup::normalize_path)
    }
    if !apps.iter().any(offline) {
        return;
    }
    let mut occupied = apps
        .iter()
        .filter(|app| !offline(app))
        .flat_map(paths)
        .collect::<std::collections::HashSet<_>>();
    apps.retain(|app| {
        if !offline(app) {
            return true;
        }
        if paths(app).any(|path| occupied.contains(&path)) {
            return false;
        }
        occupied.extend(paths(app));
        true
    });
}

fn counted(apps: &[AppInfo], key: impl Fn(&AppInfo) -> String) -> BTreeMap<String, usize> {
    let mut counts = BTreeMap::new();
    for app in apps {
        *counts.entry(key(app).to_lowercase()).or_insert(0) += 1;
    }
    counts
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::app_state::cached_app;
    #[test]
    fn current_volume_wins_exact_path_collision_without_erasing_raw_offline_history() {
        let mut a = cached_app("Current", r"G:\Tools\Tool.exe");
        a.volume_id = Some("12345678".into());
        a.target_availability = Some("target.present".into());
        let mut b = a.clone();
        b.name = "Offline".into();
        b.volume_id = Some("87654321".into());
        b.target_availability = Some("target.unverifiable.unmounted_volume".into());
        let source = vec![b, a.clone()];
        let mut visible = source.clone();
        prefer_current_targets(&mut visible);
        assert_eq!(visible, vec![a]);
        assert_eq!(source.len(), 2);
    }

    #[test]
    fn unrelated_registry_scan_preserves_portable_health() {
        use crate::catalog::source::{SourceErrorKind, SourceHealthState};
        use crate::catalog::sync::{health::SourceOutcome, WatchScope};
        let make_scan = |key, answered, unreachable_folders| SourceScan {
            updates: Vec::new(),
            outcomes: vec![SourceOutcome {
                key,
                stop: None,
                answered,
                replaced: false,
                records: 0,
                duration: std::time::Duration::ZERO,
            }],
            registry_metadata: None,
            filesystem_index: None,
            volumes: None,
            unreachable_folders,
        };
        let settings = ScanSettings::default();
        let steps = StepTracker::default();
        let first = assemble(
            &CatalogCache::default(),
            make_scan("portable", false, 1),
            &settings,
            SyncRequest::Watch(WatchScope::PORTABLE),
            Instant::now(),
            1,
            &steps,
        );
        let second = assemble(
            &first,
            make_scan("registry", true, 0),
            &settings,
            SyncRequest::Watch(WatchScope::REGISTRY),
            Instant::now(),
            2,
            &steps,
        );
        let diagnostic = second.diagnostics.as_ref().unwrap();
        assert_eq!(diagnostic.unreachable_folders, 1);
        assert!(diagnostic
            .sources
            .iter()
            .any(|source| source.key.0 == "portable"
                && source.last_error == Some(SourceErrorKind::ProviderFailed)
                && source.last_attempt_at == Some(1)));
        assert!(diagnostic
            .sources
            .iter()
            .any(|source| source.key.0 == "registry" && source.state == SourceHealthState::Fresh));
        let third = assemble(
            &second,
            make_scan("portable", true, 0),
            &settings,
            SyncRequest::Watch(WatchScope::PORTABLE),
            Instant::now(),
            3,
            &steps,
        );
        let diagnostic = third.diagnostics.unwrap();
        assert_eq!(diagnostic.unreachable_folders, 0);
        assert!(diagnostic
            .sources
            .iter()
            .all(|source| source.state == SourceHealthState::Fresh));
    }
}
