use super::scan::run_coordinated_scan;
use crate::app_state::AppState;
use crate::catalog;
use crate::catalog::sync::watch_paths::WatchRoot;
use crate::catalog::sync::{SyncRequest, WatchScope};
use crate::platform::windows::change_watcher::{self, ChangeOrigin};
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc, Mutex,
};
use tauri::Manager;

pub(crate) fn restart_change_watcher(app: tauri::AppHandle) {
    let state = app.state::<AppState>();
    let Ok(directory) = crate::paths::data_dir(&app) else {
        return;
    };
    let (ticket, previous, roots) = {
        let _sync = state.lock_sync();
        let Ok(stored) = catalog::scan_settings::read_stored(&directory) else {
            return;
        };
        let mut document = if state.published_generation.load(Ordering::Acquire) == 0 {
            catalog::cache::read_hydration_document(&directory).unwrap_or_default()
        } else {
            catalog::cache::CatalogCache {
                volumes: crate::app_state::tracked_volumes(state.inner()),
                ..catalog::cache::CatalogCache::default()
            }
        };
        super::folder_scope::project_cache(&mut document, &stored);
        let Ok(mut current) = state.change_watcher.lock() else {
            return;
        };
        let ticket = state
            .watcher_generation
            .fetch_add(1, Ordering::AcqRel)
            .wrapping_add(1);
        (ticket, current.take(), (stored.settings, document.volumes))
    };
    drop(previous);
    let roots = catalog::watcher_paths(&roots.0, &roots.1);
    let paths = roots.iter().map(|root| root.path.clone()).collect();
    let callback_handle = app.clone();
    let callback = Arc::new(move |origins: Vec<ChangeOrigin>| {
        let scope = scope_for_origins(&origins, &roots);
        let handle = callback_handle.clone();
        tauri::async_runtime::spawn(async move {
            let _ = tauri::async_runtime::spawn_blocking(move || {
                if handle
                    .state::<AppState>()
                    .watcher_generation
                    .load(Ordering::Acquire)
                    != ticket
                {
                    return Ok(None);
                }
                run_coordinated_scan(&handle, SyncRequest::Watch(scope), false)
            })
            .await;
        });
    });
    let watcher = change_watcher::start(paths, callback);
    drop(publish_watcher(
        &state.watcher_generation,
        ticket,
        &state.change_watcher,
        watcher,
    ));
}

fn publish_watcher<T>(
    generation: &AtomicU64,
    ticket: u64,
    slot: &Mutex<Option<T>>,
    replacement: Option<T>,
) -> Option<T> {
    match slot.lock() {
        Ok(mut current) if generation.load(Ordering::Acquire) == ticket => {
            std::mem::replace(&mut *current, replacement)
        }
        _ => replacement,
    }
}
fn scope_for_origins(origins: &[ChangeOrigin], roots: &[WatchRoot]) -> WatchScope {
    let mut selected = None;
    for origin in origins {
        let scope = match origin {
            ChangeOrigin::Registry => WatchScope::REGISTRY,
            ChangeOrigin::Unknown => return WatchScope::ALL,
            ChangeOrigin::Directory(path) => roots
                .iter()
                .find(|root| {
                    catalog::scan_settings::folder_key(&root.path.to_string_lossy())
                        == catalog::scan_settings::folder_key(&path.to_string_lossy())
                })
                .map_or(WatchScope::ALL, |root| root.scope),
        };
        selected = Some(selected.map_or(scope, |current: WatchScope| current.union(scope)));
    }
    selected.unwrap_or(WatchScope::ALL)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn older_restart_cannot_overwrite_newer_watcher_or_clear_it_after_failed_start() {
        let generation = AtomicU64::new(1);
        let slot = Mutex::new(None);
        let old_ticket = generation.load(Ordering::Acquire);
        let new_ticket = generation.fetch_add(1, Ordering::AcqRel) + 1;
        assert_eq!(
            publish_watcher(&generation, new_ticket, &slot, Some("latest")),
            None
        );
        assert_eq!(
            publish_watcher(&generation, old_ticket, &slot, Some("stale")),
            Some("stale")
        );
        assert_eq!(
            publish_watcher::<&str>(&generation, old_ticket, &slot, None),
            None
        );
        assert_eq!(*slot.lock().unwrap(), Some("latest"));
        assert_eq!(
            publish_watcher(&generation, new_ticket, &slot, None),
            Some("latest")
        );
        assert_eq!(*slot.lock().unwrap(), None);
    }

    #[test]
    fn blocked_constructor_cannot_dispose_the_installed_new_guard() {
        let generation = AtomicU64::new(1);
        let slot = Mutex::new(None);
        let (ready, waiting) = std::sync::mpsc::channel();
        let (finish, release) = std::sync::mpsc::channel();
        std::thread::scope(|scope| {
            let generation_ref = &generation;
            let slot_ref = &slot;
            let older = scope.spawn(move || {
                let old_ticket = generation_ref.load(Ordering::Acquire);
                ready.send(()).unwrap();
                release.recv().unwrap();
                publish_watcher(generation_ref, old_ticket, slot_ref, Some("old roots"))
            });
            waiting.recv().unwrap();
            let ticket = generation.fetch_add(1, Ordering::AcqRel) + 1;
            assert_eq!(
                publish_watcher(&generation, ticket, &slot, Some("new roots")),
                None
            );
            finish.send(()).unwrap();
            assert_eq!(older.join().unwrap(), Some("old roots"));
            assert_eq!(*slot.lock().unwrap(), Some("new roots"));
        });
    }

    #[test]
    fn unknown_origin_requests_full_watch_coverage() {
        assert_eq!(
            scope_for_origins(&[ChangeOrigin::Unknown], &[]),
            WatchScope::ALL
        );
    }
}
