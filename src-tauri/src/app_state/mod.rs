mod catalog_generation;
mod catalog_memory;
mod launch_waits;

pub(crate) use catalog_memory::{
    app_details_target_for, cached_app_details_for, cached_details_for_catalog, known_catalog_ids,
    remember_app_details, remember_catalog, remember_observed_catalog, remember_volumes,
    tracked_volumes,
};
pub(crate) use launch_waits::LaunchWaitLimiter;

use crate::catalog::cache::CachedAppDetails;
use crate::catalog::scan_coordinator::ScanCoordinator;
use crate::catalog::sync::{RetryBudget, RetryGuard, ScanCommit};
use crate::catalog::volumes::TrackedVolume;
use crate::catalog::{self, AppDetailsTarget, LaunchKind};
use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct CloseTarget {
    pub(crate) identity_witness: String,
    pub(crate) volume_id: Option<String>,
    pub(crate) path: String,
    pub(crate) install_root: Option<String>,
    pub(crate) blocked: bool,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct LaunchTarget {
    pub(crate) identity_witness: String,
    pub(crate) kind: LaunchKind,
    pub(crate) path: String,
    pub(crate) arguments: Option<String>,
    pub(crate) volume_id: Option<String>,
}

#[derive(Default)]
pub(crate) struct AppState {
    pub(crate) catalog_generation: catalog_generation::CatalogGeneration,
    pub(crate) published_generation: std::sync::atomic::AtomicU64,
    pub(crate) hydration_epoch: std::sync::atomic::AtomicU64,
    pub(crate) catalog_ids: Mutex<HashSet<String>>,
    pub(crate) published_availability: Mutex<HashMap<String, Option<String>>>,
    pub(crate) launch_targets: Mutex<HashMap<String, LaunchTarget>>,
    pub(crate) close_targets: Mutex<HashMap<String, CloseTarget>>,
    pub(crate) app_details_targets: Mutex<HashMap<String, AppDetailsTarget>>,
    pub(crate) app_details_cache: Mutex<HashMap<String, CachedAppDetails>>,
    pub(crate) launch_waits: Arc<LaunchWaitLimiter>,
    pub(crate) sync_lock: Mutex<()>,
    pub(crate) scan_coordinator: ScanCoordinator<ScanCommit>,
    pub(crate) hydration_queue: Mutex<catalog::hydration::HydrationQueue>,
    pub(crate) watcher_generation: std::sync::atomic::AtomicU64,
    pub(crate) change_watcher:
        Mutex<Option<crate::platform::windows::change_watcher::WatcherGuard>>,
    pub(crate) volume_watcher:
        Mutex<Option<crate::platform::windows::volume_watcher::VolumeWatcherGuard>>,
    pub(crate) global_shortcut:
        Mutex<Option<crate::platform::windows::global_shortcut::ShortcutGuard>>,
    pub(crate) shortcut_status: Mutex<crate::platform::windows::global_shortcut::Status>,
    pub(crate) tracked_volumes: Mutex<Vec<TrackedVolume>>,
    pub(crate) retry_budget: Arc<Mutex<RetryBudget>>,
    pub(crate) scan_retry: Mutex<Option<RetryGuard>>,
}

impl AppState {
    pub(crate) fn lock_shortcut(
        &self,
    ) -> std::sync::MutexGuard<'_, Option<crate::platform::windows::global_shortcut::ShortcutGuard>>
    {
        self.global_shortcut
            .lock()
            .unwrap_or_else(|err| err.into_inner())
    }

    pub(crate) fn lock_sync(&self) -> std::sync::MutexGuard<'_, ()> {
        self.sync_lock.lock().unwrap_or_else(|poisoned| {
            log::warn!("Synchronization lock recovered after a panic");
            poisoned.into_inner()
        })
    }
}

#[cfg(test)]
pub(crate) fn cached_app(name: &str, path: &str) -> catalog::AppInfo {
    use crate::catalog::{AppInfo, SourceKind};
    AppInfo {
        id: path.into(),
        name: name.into(),
        path: path.into(),
        icon_base64: None,
        artifact_kind: Default::default(),
        category: catalog::AppCategory::Other,
        launch_kind: LaunchKind::Executable,
        source_kind: SourceKind::Registry,
        description: None,
        version: None,
        publisher: None,
        product_name: None,
        original_filename: None,
        install_location: None,
        can_uninstall: false,
        resolved_path: None,
        shortcut_icon_path: None,
        launch_arguments: None,
        canonical_identity: None,
        preference_identity: None,
        legacy_preference_identities: Vec::new(),
        visibility_class: Default::default(),
        visibility_score: 0,
        visibility_reasons: Vec::new(),
        target_availability: None,
        category_reasons: Vec::new(),
        close_risk: None,
        scan_folder: None,
        volume_id: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_poisoned_synchronization_lock_still_admits_the_next_commit() {
        let state = Arc::new(AppState::default());
        let panicking = Arc::clone(&state);
        let crashed = std::thread::spawn(move || {
            let _guard = panicking.sync_lock.lock().expect("the lock starts healthy");
            panic!("a scan panicked while holding the synchronization lock");
        })
        .join();

        assert!(crashed.is_err());
        assert!(state.sync_lock.is_poisoned());
        assert!(state.sync_lock.lock().is_err());

        drop(state.lock_sync());
        drop(state.lock_sync());
    }
}
