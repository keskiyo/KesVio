use crate::app_state::AppState;
use crate::catalog;
use crate::catalog::cache::{self, CatalogCache, LearnedAppMetadata};
use std::collections::HashMap;
use tauri::{Emitter, Manager};

pub(crate) fn enqueue_hydration(
    app: tauri::AppHandle,
    app_data_dir: std::path::PathBuf,
    generation: u64,
    ids: Vec<String>,
    priority: bool,
) {
    let should_start = {
        let state = app.state::<AppState>();
        state
            .hydration_queue
            .lock()
            .is_ok_and(|mut queue| queue.enqueue(generation, ids, priority))
    };
    if !should_start {
        return;
    }
    tauri::async_runtime::spawn(async move {
        let hydration_dir = app_data_dir.clone();
        let worker_app = app.clone();
        let hydrated = tauri::async_runtime::spawn_blocking(move || {
            let started_at = std::time::Instant::now();
            let state = worker_app.state::<AppState>();
            let Some(mut document) = cache::read_hydration_document(&hydration_dir) else {
                return Vec::new();
            };
            if document.generation != generation {
                return Vec::new();
            }
            document.apply_learned_metadata();
            let apps = document
                .apps
                .into_iter()
                .map(|app| (app.id.clone(), app))
                .collect::<HashMap<_, _>>();
            const BATCH: usize = 24;
            let mut patches = Vec::new();
            let mut batch: Vec<catalog::hydration::AppHydrationPatch> = Vec::new();
            let mut written_icons: Vec<(String, String)> = Vec::new();
            loop {
                let id = {
                    let Ok(mut queue) = state.hydration_queue.lock() else {
                        break;
                    };
                    let id = queue.pop(generation);
                    if id.is_none() {
                        queue.finish(generation);
                    }
                    id
                };
                let Some(id) = id else {
                    break;
                };
                if let Some(app_info) = apps.get(&id) {
                    let outcome =
                        catalog::hydration::hydrate_one(&hydration_dir, app_info, generation);
                    if let Some(written) = outcome.written_icon {
                        written_icons.push(written);
                    }
                    batch.push(outcome.patch.clone());
                    patches.push(outcome.patch);
                    if batch.len() >= BATCH {
                        let _ = worker_app.emit("catalog://patches", &batch);
                        batch.clear();
                    }
                }
                if let Ok(mut queue) = state.hydration_queue.lock() {
                    queue.complete(generation, &id);
                }
            }
            if !batch.is_empty() {
                let _ = worker_app.emit("catalog://patches", &batch);
            }
            catalog::icon_cache::sweep_superseded(&hydration_dir, &written_icons);
            log::info!(
                "Hydration finished: generation={generation} patches={} icons={} written={} elapsedMs={}",
                patches.len(),
                patches
                    .iter()
                    .filter(|patch| patch.icon_base64.is_some())
                    .count(),
                written_icons.len(),
                started_at.elapsed().as_millis()
            );
            patches
        })
        .await;
        let Ok(patches) = hydrated else {
            return;
        };
        if patches.is_empty() {
            return;
        }
        let post_state = app.state::<AppState>();
        let _guard = post_state.lock_sync();
        let Some(mut document) = cache::read_hydration_document(&app_data_dir) else {
            return;
        };
        if document.generation != generation {
            return;
        }
        if apply_hydration_patches_to_document(&mut document, patches) {
            let _ = cache::write_document(&app_data_dir, &document);
        }
    });
}

fn apply_hydration_patches_to_document(
    document: &mut CatalogCache,
    patches: Vec<catalog::hydration::AppHydrationPatch>,
) -> bool {
    let mut patches = patches
        .into_iter()
        .map(|patch| (patch.id.clone(), patch))
        .collect::<HashMap<_, _>>();
    let mut changed = false;
    for target in &mut document.apps {
        let Some(patch) = patches.remove(&target.id) else {
            continue;
        };
        if let Some(metadata) = LearnedAppMetadata::from_patch(target, patch)
            .filter(|value| document.learned_metadata.get(&target.id) != Some(value))
        {
            document
                .learned_metadata
                .insert(target.id.clone(), metadata);
            changed = true;
        }
        changed |= target.icon_base64.take().is_some();
    }
    changed
}

#[cfg(test)]
mod tests;
