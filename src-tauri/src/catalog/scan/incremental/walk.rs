use super::directory::{
    cached_children_are_valid, directory_stamp, is_reparse_point, normalized_path,
};
use super::fingerprint::{fingerprints_of, verify_cached_executables};
use super::model::{
    hard_limit_reached, mark_limit, should_stop, DirectoryRecord, FilesystemIndex,
    IncrementalScanResult, ScanLimit, ScanLimits, ScanMode,
};
use crate::catalog::machine::MachineFacts;
use crate::catalog::sync::scan_steps::StepTracker;
use crate::catalog::{portable, portable_app, refresh_display_name};
use std::fs;
use std::path::Path;
use std::time::Instant;

const CANCELLATION_CHECK_INTERVAL: usize = 128;

pub(super) struct VisitContext<'a> {
    pub(super) previous: &'a FilesystemIndex,
    pub(super) mode: ScanMode,
    pub(super) excluded: &'a [String],
    pub(super) is_cancelled: &'a dyn Fn() -> bool,
    pub(super) limits: ScanLimits,
    pub(super) started_at: Instant,
    pub(super) facts: &'a MachineFacts,
    pub(super) verify_fingerprints: bool,
    pub(super) steps: &'a StepTracker,
    pub(super) on_directory: Option<&'a dyn Fn()>,
}

pub(super) fn visit_directory(
    directory: &Path,
    depth: usize,
    context: &VisitContext<'_>,
    result: &mut IncrementalScanResult,
) {
    context.steps.mark("portable", &directory.to_string_lossy());
    if should_stop(result, context.limits, context.started_at)
        || (context.is_cancelled)()
        || !portable::should_visit_directory(directory, context.excluded)
    {
        return;
    }
    let Some(modified_nanos) = directory_stamp(directory) else {
        return;
    };
    if let Some(on_directory) = context.on_directory {
        on_directory();
    }
    let key = normalized_path(directory);
    let cached = context.previous.directories.get(&key);
    if let Some(previous) = cached.filter(|record| {
        context.mode == ScanMode::Incremental
            && record.modified_nanos == modified_nanos
            && cached_children_are_valid(&key, &record.child_directories)
    }) {
        let mut record = reused(previous);
        if context.verify_fingerprints {
            let (apps, executables) =
                verify_cached_executables(&record, context.facts, &mut result.statistics);
            record.apps = apps;
            record.executables = executables;
        }
        result.apps.extend(record.apps.iter().cloned());
        result.index.directories.insert(key, record);
        for child in &previous.child_directories {
            if depth >= context.limits.max_depth {
                mark_limit(result, ScanLimit::Depth);
                continue;
            }
            visit_directory(Path::new(child), depth + 1, context, result);
            if should_stop(result, context.limits, context.started_at) {
                return;
            }
        }
        return;
    }

    let Ok(entries) = fs::read_dir(directory) else {
        if let Some(record) = cached.map(reused) {
            result.apps.extend(record.apps.iter().cloned());
            result.index.directories.insert(key, record);
        }
        return;
    };
    result.statistics.directories_enumerated += 1;
    let mut children = Vec::new();
    let mut direct_apps = Vec::new();
    for entry in entries.filter_map(Result::ok) {
        if should_stop(result, context.limits, context.started_at) {
            break;
        }
        if result
            .statistics
            .entries_seen
            .is_multiple_of(CANCELLATION_CHECK_INTERVAL)
            && (context.is_cancelled)()
        {
            break;
        }
        result.statistics.entries_seen += 1;
        let path = entry.path();
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        if file_type.is_symlink() {
            continue;
        }
        if file_type.is_dir() {
            if is_reparse_point(&path) {
                continue;
            } else if depth >= context.limits.max_depth {
                mark_limit(result, ScanLimit::Depth);
            } else if portable::should_visit_directory(&path, context.excluded) {
                children.push(path.to_string_lossy().into_owned());
            }
        } else if file_type.is_file() && portable::is_portable_candidate(&path) {
            result.statistics.executables_inspected += 1;
            if let Some(app) = portable_app(path, context.facts) {
                direct_apps.push(app);
            }
        }
    }
    children.sort_by_cached_key(|path| path.to_lowercase());
    direct_apps.sort_by_cached_key(|app| app.path.to_lowercase());
    result.apps.extend(direct_apps.iter().cloned());
    if !hard_limit_reached(result) {
        result.index.directories.insert(
            key,
            DirectoryRecord {
                modified_nanos,
                child_directories: children.clone(),
                executables: fingerprints_of(&direct_apps),
                apps: direct_apps,
            },
        );
    }
    for child in children {
        if should_stop(result, context.limits, context.started_at) {
            return;
        }
        visit_directory(Path::new(&child), depth + 1, context, result);
    }
}

fn reused(cached: &DirectoryRecord) -> DirectoryRecord {
    let mut record = cached.clone();
    for app in &mut record.apps {
        refresh_display_name(app);
    }
    record
}
