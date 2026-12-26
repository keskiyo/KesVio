use crate::app_state::AppState;
use crate::catalog;
use crate::catalog::cache::{self, CatalogCache, LearnedAppMetadata};
use crate::catalog::hydration::{AppHydrationPatch, HydrationOutcome};
use publication::Publication;
use std::sync::atomic::Ordering;
mod publication;
use std::collections::HashMap;
use tauri::{Emitter, Manager};

pub(crate) fn enqueue_hydration(
    app: tauri::AppHandle,
    app_data_dir: std::path::PathBuf,
    generation: u64,
    ids: Vec<String>,
    priority: bool,
) {
    let (should_start, epoch) = {
        let state = app.state::<AppState>();
        let epoch = state.hydration_epoch.load(Ordering::Acquire);
        let start = state
            .hydration_queue
            .lock()
            .is_ok_and(|mut queue| queue.enqueue((generation, epoch), ids, priority));
        (start, epoch)
    };
    if !should_start {
        return;
    }
    tauri::async_runtime::spawn(async move {
        let worker_app = app.clone();
        let result = tauri::async_runtime::spawn_blocking(move || {
            run_worker(&worker_app, &app_data_dir, generation, epoch)
        })
        .await;
        if !matches!(result, Ok(true)) {
            if let Ok(mut queue) = app.state::<AppState>().hydration_queue.lock() {
                queue.abort((generation, epoch));
            }
        }
    });
}

fn run_worker(
    app: &tauri::AppHandle,
    directory: &std::path::Path,
    generation: u64,
    epoch: u64,
) -> bool {
    let started_at = std::time::Instant::now();
    let state = app.state::<AppState>();
    let Some(mut document) = cache::read_hydration_document(directory) else {
        return false;
    };
    if document.generation != generation {
        return false;
    }
    let Ok(stored) = catalog::scan_settings::read_stored(directory) else {
        return false;
    };
    let publication = Publication {
        state: state.inner(),
        directory,
        generation,
        epoch,
        stored: &stored,
    };
    super::folder_scope::project_cache(&mut document, &stored);
    let learned = document.learned_metadata;
    let apps = document
        .apps
        .into_iter()
        .map(|app| (app.id.clone(), app))
        .collect::<HashMap<_, _>>();
    const BATCH: usize = 24;
    let mut patches = Vec::new();
    let mut batch = Vec::new();
    let mut mounted = Vec::new();
    let mut volume_checks_left = 0;
    loop {
        if !publication.is_current() {
            return false;
        }
        let Ok(mut queue) = state.hydration_queue.lock() else {
            return false;
        };
        let id = queue.pop((generation, epoch));
        drop(queue);
        if let Some(id) = id {
            if let Some(app_info) = apps.get(&id) {
                let mut scoped;
                let app_info = if app_info.volume_id.is_some() {
                    if volume_checks_left == 0 {
                        mounted = crate::platform::windows::volumes::mounted_volumes();
                        volume_checks_left = BATCH;
                    }
                    volume_checks_left -= 1;
                    scoped = app_info.clone();
                    super::document::refresh_cached_volume_availability(
                        std::slice::from_mut(&mut scoped),
                        &mounted,
                    );
                    &scoped
                } else {
                    app_info
                };
                if let Some(outcome) = catalog::hydration::hydrate_one(
                    directory,
                    app_info,
                    generation,
                    learned.get(&id),
                ) {
                    batch.push(outcome);
                }
                if batch.len() >= BATCH && !flush_batch(app, &publication, &mut batch, &mut patches)
                {
                    return false;
                }
            }
            if let Ok(mut queue) = state.hydration_queue.lock() {
                queue.complete((generation, epoch), &id);
            }
            continue;
        }
        if !flush_batch(app, &publication, &mut batch, &mut patches) {
            return false;
        }
        if !patches.is_empty() {
            let _guard = state.lock_sync();
            if !publication.is_current() || !publication.settings_current() {
                return false;
            }
            let Some(mut document) = cache::read_hydration_document(directory) else {
                return false;
            };
            if document.generation != generation {
                return false;
            }
            log::info!(
                "Hydration finished: generation={generation} patches={} elapsedMs={}",
                patches.len(),
                started_at.elapsed().as_millis()
            );
            if apply_hydration_patches_to_document(&mut document, std::mem::take(&mut patches)) {
                let _ = cache::write_document(directory, &document);
            }
        }
        let Ok(mut queue) = state.hydration_queue.lock() else {
            return false;
        };
        if queue.finish_if_idle((generation, epoch)) {
            return true;
        }
    }
}

type MetadataPatch = (AppHydrationPatch, Option<String>);

fn flush_batch(
    app: &tauri::AppHandle,
    publication: &Publication<'_>,
    batch: &mut Vec<HydrationOutcome>,
    patches: &mut Vec<MetadataPatch>,
) -> bool {
    if batch.is_empty() {
        return publication.is_current();
    }
    if !publication.publish_icons(batch) || !publication.is_current() {
        return false;
    }
    if batch.is_empty() {
        return true;
    }
    let emitted = batch
        .drain(..)
        .map(|outcome| {
            let mut metadata = outcome.patch.clone();
            metadata.icon_base64 = None;
            patches.push((metadata, outcome.metadata_fingerprint));
            outcome.patch
        })
        .collect::<Vec<_>>();
    let _ = app.emit("catalog://patches", &emitted);
    true
}

fn apply_hydration_patches_to_document(
    document: &mut CatalogCache,
    patches: Vec<MetadataPatch>,
) -> bool {
    let mut patches = patches
        .into_iter()
        .map(|(patch, fingerprint)| (patch.id.clone(), (patch, fingerprint)))
        .collect::<HashMap<_, _>>();
    let mut changed = false;
    for target in &mut document.apps {
        let Some((patch, fingerprint)) = patches.remove(&target.id) else {
            continue;
        };
        let may_replace = match fingerprint.as_ref() {
            Some(fingerprint) => {
                catalog::hydration::verified_target_fingerprint(target).as_ref()
                    == Some(fingerprint)
            }
            None => !document
                .learned_metadata
                .get(&target.id)
                .is_some_and(LearnedAppMetadata::has_verified_fingerprint),
        };
        if may_replace {
            if let Some(metadata) = LearnedAppMetadata::from_patch(target, patch, fingerprint)
                .filter(|value| document.learned_metadata.get(&target.id) != Some(value))
            {
                document
                    .learned_metadata
                    .insert(target.id.clone(), metadata);
                changed = true;
            }
        }
        changed |= target.icon_base64.take().is_some();
    }
    changed
}
#[cfg(test)]
mod tests;
