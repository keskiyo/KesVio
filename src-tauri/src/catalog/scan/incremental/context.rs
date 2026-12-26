use super::model::{
    mark_limit, FilesystemIndex, IncrementalScanResult, ScanLimit, ScanLimits, ScanMode,
};
use crate::catalog::machine::MachineFacts;
use crate::catalog::sync::scan_steps::StepTracker;
use std::cell::Cell;
use std::time::Instant;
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
    pub(super) cached_checks: Cell<usize>,
    pub(super) cached_limit: Cell<Option<ScanLimit>>,
}

impl VisitContext<'_> {
    pub(super) fn allow_cached(&self, enumerated: usize) -> bool {
        if (self.is_cancelled)() {
            return false;
        }
        if self.started_at.elapsed() >= self.limits.max_duration {
            self.cached_limit.set(Some(ScanLimit::Time));
            return false;
        }
        let count = self.cached_checks.get();
        if count.saturating_add(enumerated) >= self.limits.max_entries {
            self.cached_limit.set(Some(ScanLimit::Entries));
            return false;
        }
        self.cached_checks.set(count.saturating_add(1));
        true
    }

    pub(super) fn cached_stopped(&self, result: &mut IncrementalScanResult) -> bool {
        if let Some(limit) = self.cached_limit.get() {
            mark_limit(result, limit);
        }
        (self.is_cancelled)() || self.cached_limit.get().is_some()
    }
}
