use super::run_blocking;
use crate::app_state::{remember_observed_catalog, AppState};
use crate::catalog::sync::{
    cancel_pending_retry, load_observed_document, run_coordinated_scan, SyncRequest,
};
use crate::catalog::{self, cache, CatalogAppDto};
use crate::error::AppError;
use crate::lifecycle::{LifecycleState, STARTUP_SCAN_DELAY};
use crate::paths;
use serde::Serialize;
use std::sync::Arc;
use std::time::Instant;
use tauri::Manager;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CatalogSnapshot {
    apps: Vec<CatalogAppDto>,
    has_cache: bool,
    generation: u64,
    diagnostics: Option<cache::CatalogDiagnostics>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CatalogScanResult {
    apps: Vec<CatalogAppDto>,
    generation: u64,
    diagnostics: Option<cache::CatalogDiagnostics>,
}

impl From<crate::catalog::sync::ScanCommit> for CatalogScanResult {
    fn from(commit: crate::catalog::sync::ScanCommit) -> Self {
        Self {
            apps: commit.apps.iter().map(CatalogAppDto::from).collect(),
            generation: commit.generation,
            diagnostics: commit.diagnostics,
        }
    }
}

#[cfg(test)]
pub(super) fn snapshot_sample(app: &crate::catalog::AppInfo) -> CatalogSnapshot {
    CatalogSnapshot {
        apps: vec![CatalogAppDto::from(app)],
        has_cache: true,
        generation: 7,
        diagnostics: None,
    }
}

#[cfg(test)]
pub(super) fn scan_result_sample(app: &crate::catalog::AppInfo) -> CatalogScanResult {
    CatalogScanResult {
        apps: vec![CatalogAppDto::from(app)],
        generation: 7,
        diagnostics: Some(cache::CatalogDiagnostics::default()),
    }
}

#[tauri::command]
pub(crate) async fn get_apps(app: tauri::AppHandle) -> Result<CatalogSnapshot, AppError> {
    let app_data_dir =
        paths::data_dir(&app).map_err(|error| AppError::AppDataDir(error.to_string()))?;
    let cache_dir = app_data_dir.clone();
    let handle = app.clone();
    let cached = run_blocking("Catalog cache read", move || {
        let state = handle.state::<AppState>();
        let _guard = state.lock_sync();
        let cached = load_observed_document(&cache_dir);
        let accepted = cached.as_ref().map_or_else(
            || {
                state
                    .published_generation
                    .load(std::sync::atomic::Ordering::Acquire)
                    == 0
            },
            |document| remember_observed_catalog(state.inner(), document),
        );
        if !accepted {
            return Err(AppError::Other(
                "Catalog cache is older than its published generation; refresh required".into(),
            ));
        }
        Ok(cached)
    })
    .await??;
    let has_cache = cached.is_some();
    let document = cached.unwrap_or_default();
    let generation = document.generation;
    let diagnostics = document.diagnostics.clone();
    let apps = document.apps;
    Ok(CatalogSnapshot {
        has_cache,
        apps: apps.iter().map(CatalogAppDto::from).collect(),
        generation,
        diagnostics,
    })
}

#[tauri::command]
pub(crate) async fn refresh_apps(app: tauri::AppHandle) -> Result<CatalogScanResult, AppError> {
    let commit = tauri::async_runtime::spawn_blocking(move || {
        run_coordinated_scan(&app, SyncRequest::Refresh, true)?.ok_or(AppError::Coalesced {
            what: "Application refresh",
        })
    })
    .await
    .map_err(|error| AppError::Interrupted {
        context: "Application scanning",
        source: error.to_string(),
    })??;
    Ok(CatalogScanResult::from(commit))
}

#[tauri::command]
pub(crate) async fn force_full_scan(app: tauri::AppHandle) -> Result<CatalogScanResult, AppError> {
    let commit = tauri::async_runtime::spawn_blocking(move || {
        run_coordinated_scan(&app, SyncRequest::Force, true)?.ok_or(AppError::Coalesced {
            what: "Application scan",
        })
    })
    .await
    .map_err(|error| AppError::Interrupted {
        context: "Application scanning",
        source: error.to_string(),
    })??;
    Ok(CatalogScanResult::from(commit))
}

fn reset_catalog_document(
    app_data_dir: &std::path::Path,
    state: &AppState,
) -> Result<(), AppError> {
    if cache::has_newer_schema(app_data_dir) {
        return Err(AppError::ResetCatalogCache(
            "Catalog cache contains a newer schema".into(),
        ));
    }
    let published_generation = state
        .published_generation
        .load(std::sync::atomic::Ordering::Acquire);
    let tracked = state
        .tracked_volumes
        .lock()
        .map_err(|_| AppError::ResetCatalogCache("Published volume history unavailable".into()))?
        .clone();
    catalog::scan_settings::preserve_legacy_bindings_before_reset(
        app_data_dir,
        Some((published_generation, &tracked)),
    )
    .map_err(|error| AppError::SaveScanSettings(error.to_string()))?;
    cache::reset(app_data_dir).map_err(|error| AppError::ResetCatalogCache(error.to_string()))
}

#[tauri::command]
pub(crate) async fn reset_catalog_cache(
    app: tauri::AppHandle,
) -> Result<CatalogScanResult, AppError> {
    let commit = tauri::async_runtime::spawn_blocking(move || {
        let app_data_dir =
            paths::data_dir(&app).map_err(|error| AppError::AppDataDir(error.to_string()))?;
        {
            let state = app.state::<AppState>();
            cancel_pending_retry(state.inner());
            let _guard = state.lock_sync();
            if let Some(generation) = cache::stored_generation(&app_data_dir) {
                state.catalog_generation.observe(generation);
            }
            reset_catalog_document(&app_data_dir, state.inner())?;
            state
                .hydration_epoch
                .fetch_add(1, std::sync::atomic::Ordering::AcqRel);
            catalog::icon_cache::clear(&app_data_dir)
                .map_err(|error| AppError::ResetIconCache(error.to_string()))?;
        }
        run_coordinated_scan(&app, SyncRequest::Force, true)?.ok_or(AppError::Coalesced {
            what: "Catalog reset scan",
        })
    })
    .await
    .map_err(|error| AppError::Interrupted {
        context: "Catalog reset",
        source: error.to_string(),
    })??;
    Ok(CatalogScanResult::from(commit))
}

#[tauri::command]
pub(crate) fn start_background_sync(app: tauri::AppHandle) {
    tauri::async_runtime::spawn(async move {
        let handle = app.clone();
        let _ = tauri::async_runtime::spawn_blocking(move || {
            let lifecycle = Arc::clone(&handle.state::<Arc<LifecycleState>>());
            let deferred_since = Instant::now();
            if lifecycle.wait_out_quiet_start(STARTUP_SCAN_DELAY) {
                log::info!(
                    "Startup scan deferred by quiet start: waitedMs={}",
                    deferred_since.elapsed().as_millis()
                );
            }
            run_coordinated_scan(&handle, SyncRequest::Startup, false)
        })
        .await;
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::app_state::cached_app;

    fn legacy_reset_fixture(root: &std::path::Path, backup_only: bool) {
        use crate::catalog::volumes::TrackedVolume;
        let settings = br#"{"autoScanFixedDrives":false,"includedPaths":["F:\\Tools","G:\\Other","H:\\Explicit"],"volumeBindings":{"h:\\explicit":null},"futureField":{"enabled":true}}"#;
        std::fs::write(root.join("scan-settings.json"), settings).unwrap();
        let volumes = [
            (r"F:\Tools", "11111111"),
            (r"G:\Other", "33333333"),
            (r"H:\Explicit", "44444444"),
        ]
        .into_iter()
        .map(|(folder, serial)| TrackedVolume {
            folder: folder.into(),
            serial: serial.into(),
            label: String::new(),
            filesystem: String::new(),
            mounted_at: Some(folder.into()),
        })
        .collect();
        let document = cache::CatalogCache {
            schema_version: 12,
            generation: 7,
            volumes,
            ..Default::default()
        };
        cache::write_document(root, &document).unwrap();
        if backup_only {
            std::fs::rename(
                root.join("apps-cache.json"),
                root.join("apps-cache.json.bak"),
            )
            .unwrap();
            std::fs::write(root.join("apps-cache.json"), "corrupt primary").unwrap();
        }
    }

    #[test]
    fn reset_preserves_legacy_bindings_before_removing_primary_or_backup() {
        use crate::catalog::volumes::{resolve_folders, TrackedVolume};
        use crate::platform::windows::volumes::{MountedVolume, VolumeIdentity};
        for backup_only in [false, true] {
            let dir = tempfile::tempdir().unwrap();
            let root = dir.path();
            legacy_reset_fixture(root, backup_only);
            reset_catalog_document(root, &AppState::default()).unwrap();
            assert!(cache::read_hydration_document(root).is_none());
            let stored = catalog::scan_settings::read_stored(root).unwrap();
            assert_eq!(
                stored.volume_bindings.get(r"f:\tools"),
                Some(&Some("11111111".into()))
            );
            assert_eq!(
                stored.volume_bindings.get(r"g:\other"),
                Some(&Some("33333333".into()))
            );
            assert_eq!(stored.volume_bindings.get(r"h:\explicit"), Some(&None));
            let bytes = std::fs::read(root.join("scan-settings.json")).unwrap();
            let json: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
            assert_eq!(json["futureField"]["enabled"], true);
            let tracking = TrackedVolume {
                folder: r"F:\Tools".into(),
                serial: stored.volume_bindings[r"f:\tools"].clone().unwrap(),
                label: String::new(),
                filesystem: String::new(),
                mounted_at: None,
            };
            let foreign = MountedVolume {
                letter: 'F',
                identity: VolumeIdentity {
                    serial: 0x22222222,
                    label: String::new(),
                    filesystem: String::new(),
                },
            };
            let resolution = resolve_folders(&[r"F:\Tools".into()], &[tracking], &[foreign]);
            assert_eq!(resolution.tracked[0].serial, "11111111");
            assert_eq!(resolution.tracked[0].mounted_at, None);
            reset_catalog_document(root, &AppState::default()).unwrap();
            assert_eq!(
                std::fs::read(root.join("scan-settings.json")).unwrap(),
                bytes
            );
        }
    }

    #[test]
    fn reset_keeps_the_latest_supported_primary_or_published_history_not_older_backup() {
        for published_is_newer in [false, true] {
            let dir = tempfile::tempdir().unwrap();
            let root = dir.path();
            legacy_reset_fixture(root, false);
            let mut primary = cache::read_hydration_document(root).unwrap();
            primary.generation = 8;
            primary.volumes[0].serial = "22222222".into();
            cache::write_document(root, &primary).unwrap();
            let state = AppState::default();
            if published_is_newer {
                primary.volumes[0].serial = "55555555".into();
                crate::app_state::remember_volumes(&state, &primary.volumes);
                state
                    .published_generation
                    .store(9, std::sync::atomic::Ordering::Release);
            }
            reset_catalog_document(root, &state).unwrap();
            let expected = if published_is_newer {
                "55555555"
            } else {
                "22222222"
            };
            assert_eq!(
                catalog::scan_settings::read_stored(root)
                    .unwrap()
                    .volume_bindings
                    .get(r"f:\tools"),
                Some(&Some(expected.into()))
            );
        }
    }

    #[test]
    fn reset_preserves_cache_on_conflicting_or_unverifiable_legacy_history() {
        for corrupt in [false, true] {
            let dir = tempfile::tempdir().unwrap();
            let root = dir.path();
            legacy_reset_fixture(root, false);
            let path = root.join("apps-cache.json");
            if corrupt {
                std::fs::write(&path, "corrupt primary").unwrap();
            } else {
                let mut document = cache::read_hydration_document(root).unwrap();
                let mut conflict = document.volumes[0].clone();
                conflict.folder = r"f:/tools".into();
                conflict.serial = "22222222".into();
                document.volumes.push(conflict);
                std::fs::write(&path, serde_json::to_vec(&document).unwrap()).unwrap();
            }
            let before = std::fs::read(&path).unwrap();
            let settings_before = std::fs::read(root.join("scan-settings.json")).unwrap();
            assert!(reset_catalog_document(root, &AppState::default()).is_err());
            assert_eq!(std::fs::read(path).unwrap(), before);
            assert_eq!(
                std::fs::read(root.join("scan-settings.json")).unwrap(),
                settings_before
            );
        }
    }

    #[test]
    fn reset_rejects_older_backup_when_invalid_primary_has_newer_generation() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        legacy_reset_fixture(root, true);
        let primary = root.join("apps-cache.json");
        let backup = root.join("apps-cache.json.bak");
        let bytes =
            br#"{"schemaVersion":12,"generation":8,"apps":"invalid but header is readable"}"#;
        std::fs::write(&primary, bytes).unwrap();
        let backup_before = std::fs::read(&backup).unwrap();
        let settings_before = std::fs::read(root.join("scan-settings.json")).unwrap();
        assert_eq!(cache::stored_generation(root), Some(8));
        assert_eq!(cache::read_hydration_document(root).unwrap().generation, 7);
        assert!(reset_catalog_document(root, &AppState::default()).is_err());
        assert_eq!(std::fs::read(&primary).unwrap(), bytes);
        assert_eq!(std::fs::read(&backup).unwrap(), backup_before);
        assert_eq!(
            std::fs::read(root.join("scan-settings.json")).unwrap(),
            settings_before
        );
    }

    #[test]
    fn reset_rejects_newer_supported_backup_when_primary_history_is_older() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        legacy_reset_fixture(root, false);
        let primary = root.join("apps-cache.json");
        let backup = root.join("apps-cache.json.bak");
        let mut newer = cache::read_hydration_document(root).unwrap();
        newer.generation = 8;
        newer.volumes[0].serial = "22222222".into();
        std::fs::write(&backup, serde_json::to_vec(&newer).unwrap()).unwrap();
        let primary_before = std::fs::read(&primary).unwrap();
        let backup_before = std::fs::read(&backup).unwrap();
        let settings_before = std::fs::read(root.join("scan-settings.json")).unwrap();
        assert_eq!(cache::read_hydration_document(root).unwrap().generation, 7);
        assert!(reset_catalog_document(root, &AppState::default()).is_err());
        assert_eq!(std::fs::read(&primary).unwrap(), primary_before);
        assert_eq!(std::fs::read(&backup).unwrap(), backup_before);
        assert_eq!(
            std::fs::read(root.join("scan-settings.json")).unwrap(),
            settings_before
        );
        let state = AppState::default();
        crate::app_state::remember_volumes(&state, &newer.volumes);
        state
            .published_generation
            .store(8, std::sync::atomic::Ordering::Release);
        reset_catalog_document(root, &state).unwrap();
        assert_eq!(
            catalog::scan_settings::read_stored(root)
                .unwrap()
                .volume_bindings
                .get(r"f:\tools"),
            Some(&Some("22222222".into()))
        );
    }

    #[test]
    fn reset_preserves_orphan_or_conflicting_app_volume_evidence_in_legacy_cache() {
        use crate::catalog::source::{SourceKey, SourceSnapshot};
        for (source_only, missing_tracker) in
            [(false, true), (true, true), (false, false), (true, false)]
        {
            let dir = tempfile::tempdir().unwrap();
            let root = dir.path();
            legacy_reset_fixture(root, false);
            let mut document = cache::read_hydration_document(root).unwrap();
            document.schema_version = 12;
            if missing_tracker {
                document.volumes.remove(0);
            }
            let mut witness = cached_app("Editor", r"F:\Tools\editor.exe");
            witness.scan_folder = Some(r"F:\Tools".into());
            witness.volume_id = Some(
                if missing_tracker {
                    "11111111"
                } else {
                    "22222222"
                }
                .into(),
            );
            if source_only {
                document.sources.push(SourceSnapshot {
                    key: SourceKey("portable".into()),
                    fingerprint: None,
                    apps: vec![witness],
                    health: None,
                });
            } else {
                document.apps.push(witness);
            }
            let primary = root.join("apps-cache.json");
            std::fs::write(&primary, serde_json::to_vec(&document).unwrap()).unwrap();
            let primary_before = std::fs::read(&primary).unwrap();
            let settings_before = std::fs::read(root.join("scan-settings.json")).unwrap();
            assert!(
                reset_catalog_document(root, &AppState::default()).is_err(),
                "source_only={source_only} missing_tracker={missing_tracker}"
            );
            assert_eq!(std::fs::read(&primary).unwrap(), primary_before);
            assert_eq!(
                std::fs::read(root.join("scan-settings.json")).unwrap(),
                settings_before
            );
            let mut settings: serde_json::Value = serde_json::from_slice(&settings_before).unwrap();
            settings["volumeBindings"][r"f:\tools"] = serde_json::Value::Null;
            std::fs::write(
                root.join("scan-settings.json"),
                serde_json::to_vec(&settings).unwrap(),
            )
            .unwrap();
            reset_catalog_document(root, &AppState::default()).unwrap();
            assert_eq!(
                catalog::scan_settings::read_stored(root)
                    .unwrap()
                    .volume_bindings
                    .get(r"f:\tools"),
                Some(&None)
            );
        }
    }

    #[test]
    fn reset_refuses_to_delete_history_if_legacy_binding_write_fails() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        legacy_reset_fixture(root, false);
        let cache_before = std::fs::read(root.join("apps-cache.json")).unwrap();
        std::fs::create_dir(root.join("scan-settings.json.tmp")).unwrap();
        assert!(reset_catalog_document(root, &AppState::default()).is_err());
        assert_eq!(
            std::fs::read(root.join("apps-cache.json")).unwrap(),
            cache_before
        );
    }

    #[test]
    fn catalog_snapshot_excludes_execution_metadata_from_webview_json() {
        let mut app = cached_app("Editor", r"C:\Editor\editor.exe");
        app.id = "editor".into();
        app.launch_arguments = Some("TOP_SECRET_LAUNCH_ARGUMENTS".into());
        app.resolved_path = Some("TOP_SECRET_RESOLVED_TARGET".into());
        app.shortcut_icon_path = Some("TOP_SECRET_SHORTCUT_ICON".into());

        let json = serde_json::to_value(CatalogSnapshot {
            apps: vec![CatalogAppDto::from(&app)],
            has_cache: true,
            generation: 1,
            diagnostics: None,
        })
        .unwrap();
        let serialized = json.to_string();

        for secret in [
            "TOP_SECRET_LAUNCH_ARGUMENTS",
            "TOP_SECRET_RESOLVED_TARGET",
            "TOP_SECRET_SHORTCUT_ICON",
        ] {
            assert!(!serialized.contains(secret));
        }
        let app = &json["apps"][0];
        assert!(app.get("uninstall").is_none());
        assert!(app.get("launchArguments").is_none());
        assert!(app.get("resolvedPath").is_none());
        assert!(app.get("shortcutIconPath").is_none());
    }

    #[test]
    fn a_scan_result_carries_the_generation_that_produced_it() {
        let mut app = cached_app("Editor", r"C:\Editor\editor.exe");
        app.id = "editor".into();
        app.launch_arguments = Some("TOP_SECRET_SCAN_LAUNCH_ARGUMENTS".into());
        app.resolved_path = Some("TOP_SECRET_SCAN_RESOLVED_TARGET".into());

        let json =
            serde_json::to_value(CatalogScanResult::from(crate::catalog::sync::ScanCommit {
                apps: vec![app],
                generation: 7,
                diagnostics: Some(cache::CatalogDiagnostics {
                    unreachable_folders: 1,
                    ..Default::default()
                }),
            }))
            .unwrap();

        assert_eq!(json["generation"], 7);
        assert_eq!(json["diagnostics"]["unreachableFolders"], 1);
        assert_eq!(json["apps"][0]["id"], "editor");
        for secret in [
            "TOP_SECRET_SCAN_LAUNCH_ARGUMENTS",
            "TOP_SECRET_SCAN_RESOLVED_TARGET",
        ] {
            assert!(!json.to_string().contains(secret));
        }
    }
}
