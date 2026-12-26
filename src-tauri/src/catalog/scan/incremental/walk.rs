use super::context::VisitContext;
use super::directory::{
    cached_children_are_valid, directory_stamp, is_reparse_point, normalized_path,
};
use super::fingerprint::{fingerprints_of, verify_cached_executables};
use super::model::{
    hard_limit_reached, mark_limit, should_stop, DirectoryRecord, IncrementalScanResult, ScanLimit,
    ScanMode,
};
use crate::catalog::{portable, portable_app, refresh_display_name};
use std::fs;
use std::path::Path;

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
    let modified_nanos = match directory_stamp(directory) {
        Ok(Some(stamp)) => stamp,
        Ok(None) => return,
        Err(_) => {
            result.statistics.io_errors += 1;
            return;
        }
    };
    if let Some(on_directory) = context.on_directory {
        on_directory();
    }
    let key = normalized_path(directory);
    let cached = context.previous.directories.get(&key);
    let errors_before = result.statistics.io_errors;
    if let Some(previous) = cached.filter(|record| {
        context.mode == ScanMode::Incremental
            && record.modified_nanos == modified_nanos
            && match cached_children_are_valid(
                &key,
                &record.child_directories,
                context.excluded,
                || context.allow_cached(result.statistics.entries_seen),
            ) {
                Ok(valid) => valid,
                Err(_) => {
                    result.statistics.io_errors += 1;
                    false
                }
            }
    }) {
        let mut record = reused(previous);
        if context.verify_fingerprints {
            let enumerated = result.statistics.entries_seen;
            let Some((apps, executables)) =
                verify_cached_executables(&record, context.facts, &mut result.statistics, || {
                    context.allow_cached(enumerated)
                })
            else {
                context.cached_stopped(result);
                return;
            };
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
            if should_stop(result, context.limits, context.started_at)
                || context.cached_stopped(result)
            {
                return;
            }
        }
        return;
    }

    if context.cached_stopped(result) {
        return;
    }
    let entries = match fs::read_dir(directory) {
        Ok(entries) => entries,
        Err(error) => {
            if error.kind() != std::io::ErrorKind::NotFound {
                result.statistics.io_errors += 1;
            }
            return;
        }
    };
    result.statistics.directories_enumerated += 1;
    let mut children = Vec::new();
    let mut direct_apps = Vec::new();
    for entry in entries {
        if should_stop(result, context.limits, context.started_at) || context.cached_stopped(result)
        {
            break;
        }
        if result
            .statistics
            .entries_seen
            .saturating_add(context.cached_checks.get())
            >= context.limits.max_entries
        {
            mark_limit(result, ScanLimit::Entries);
            break;
        }
        result.statistics.entries_seen += 1;
        let entry = match entry {
            Ok(entry) => entry,
            Err(_) => {
                result.statistics.io_errors += 1;
                continue;
            }
        };
        let path = entry.path();
        let file_type = match entry.file_type() {
            Ok(file_type) => file_type,
            Err(error) => {
                if error.kind() != std::io::ErrorKind::NotFound {
                    result.statistics.io_errors += 1;
                }
                continue;
            }
        };
        if file_type.is_symlink() {
            continue;
        }
        if file_type.is_dir() {
            if depth >= context.limits.max_depth {
                mark_limit(result, ScanLimit::Depth);
            } else if !portable::should_visit_directory(&path, context.excluded)
                || !is_reparse_point(&path)
            {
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
    if !hard_limit_reached(result)
        && !(context.is_cancelled)()
        && result.statistics.io_errors == errors_before
    {
        let Some(executables) = fingerprints_of(&direct_apps, &mut result.statistics, || {
            !(context.is_cancelled)() && context.started_at.elapsed() < context.limits.max_duration
        }) else {
            if context.started_at.elapsed() >= context.limits.max_duration {
                mark_limit(result, ScanLimit::Time);
            }
            return;
        };
        if result.statistics.io_errors == errors_before {
            result.index.directories.insert(
                key,
                DirectoryRecord {
                    modified_nanos,
                    child_directories: children.clone(),
                    executables,
                    apps: direct_apps,
                },
            );
        }
    }
    for child in children {
        if should_stop(result, context.limits, context.started_at) || context.cached_stopped(result)
        {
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
