use super::scan::{process_scan_chain, ScanCommit};
use super::{SyncRequest, WatchScope};
use crate::app_state::AppState;
use crate::catalog::cache::CatalogDiagnostics;
use crate::catalog::scan_coordinator::{ScanJob, Submission};
use crate::catalog::source::{SourceErrorKind, SourceHealth};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::Duration;
use tauri::Manager;

pub(crate) const RETRY_DELAYS: [Duration; 3] = [
    Duration::from_secs(5),
    Duration::from_secs(20),
    Duration::from_secs(60),
];

#[derive(Debug, Default)]
pub(crate) struct RetryBudget {
    attempts: usize,
    generation: u64,
    pending: Option<(WatchScope, Arc<AtomicBool>)>,
}

impl RetryBudget {
    fn plan(&mut self, scope: WatchScope, cancelled: &Arc<AtomicBool>) -> Option<(Duration, u64)> {
        if self.pending.is_some() {
            self.update_pending(scope, cancelled);
            return None;
        }
        let delay = *RETRY_DELAYS.get(self.attempts)?;
        self.generation += 1;
        self.pending = Some((scope, Arc::clone(cancelled)));
        Some((delay, self.generation))
    }

    fn update_pending(&mut self, scope: WatchScope, cancelled: &Arc<AtomicBool>) {
        if let Some(pending) = &mut self.pending {
            *pending = (scope, Arc::clone(cancelled));
        }
    }

    fn take_scope(&mut self, generation: u64) -> Option<WatchScope> {
        if !self.is_current(generation) {
            return None;
        }
        let (scope, cancelled) = self.pending.take()?;
        if cancelled.load(Ordering::Relaxed) {
            return None;
        }
        self.attempts += 1;
        Some(scope)
    }

    #[cfg(test)]
    fn next_delay(&mut self) -> Option<(Duration, u64)> {
        let planned = self.plan(WatchScope::ALL, &Arc::new(AtomicBool::new(false)))?;
        self.take_scope(planned.1)?;
        Some(planned)
    }

    pub(crate) fn reset(&mut self) {
        self.attempts = 0;
        self.cancel();
    }

    pub(crate) fn cancel(&mut self) {
        self.pending = None;
        self.generation += 1;
    }

    pub(crate) fn is_current(&self, generation: u64) -> bool {
        self.generation == generation
    }

    #[cfg(test)]
    fn attempts(&self) -> usize {
        self.attempts
    }
}

pub(crate) struct RetryGuard {
    stop: mpsc::Sender<()>,
    thread: Option<JoinHandle<()>>,
}

impl Drop for RetryGuard {
    fn drop(&mut self) {
        let _ = self.stop.send(());
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

pub(super) fn transient_scope(diagnostics: &CatalogDiagnostics) -> Option<WatchScope> {
    let mut scope: Option<WatchScope> = None;
    let mut widen = |next: WatchScope| {
        scope = Some(scope.map_or(next, |current| current.union(next)));
    };
    for source in &diagnostics.sources {
        if let Some(next) = transient_source_scope(source) {
            widen(next);
        }
    }
    if diagnostics.unreachable_folders > 0 {
        widen(WatchScope::PORTABLE);
    }
    scope
}

fn transient_source_scope(source: &SourceHealth) -> Option<WatchScope> {
    if !matches!(
        source.last_error,
        Some(SourceErrorKind::ProviderFailed | SourceErrorKind::TimedOut)
    ) {
        return None;
    }
    Some(match source.key.0.as_str() {
        crate::catalog::source::START_MENU_SOURCE => WatchScope::START_MENU,
        crate::catalog::source::REGISTRY_SOURCE
        | crate::catalog::source::START_APPS_SOURCE
        | crate::catalog::source::INSTALLER_CACHE_SOURCE => WatchScope::REGISTRY,
        "portable" => WatchScope::PORTABLE,
        _ => WatchScope::ALL,
    })
}

#[derive(Debug, PartialEq, Eq)]
enum RetryDecision {
    Reset,
    Preserve(WatchScope),
    Schedule(WatchScope),
}

fn retry_decision(request: SyncRequest, diagnostics: &CatalogDiagnostics) -> RetryDecision {
    let Some(scope) = transient_scope(diagnostics) else {
        return RetryDecision::Reset;
    };
    let SyncRequest::Watch(attempted) = request else {
        return RetryDecision::Schedule(scope);
    };
    let attempted_failure = diagnostics.sources.iter().any(|source| {
        let Some(failed) = transient_source_scope(source) else {
            return false;
        };
        // Registry itself is always scanned; Start apps and installer cache
        // are only visited on registry scope.
        source.key.0 == crate::catalog::source::REGISTRY_SOURCE || attempted.contains(failed)
    }) || (diagnostics.unreachable_folders > 0
        && attempted.contains(WatchScope::PORTABLE));
    if attempted_failure {
        RetryDecision::Schedule(scope)
    } else {
        RetryDecision::Preserve(scope)
    }
}

pub(super) fn schedule(
    budget: &Arc<Mutex<RetryBudget>>,
    delay: Duration,
    generation: u64,
    fire: impl FnOnce() + Send + 'static,
) -> RetryGuard {
    let (stop, stopped) = mpsc::channel::<()>();
    let budget = Arc::clone(budget);
    let thread = std::thread::spawn(move || {
        if !matches!(stopped.recv_timeout(delay), Err(RecvTimeoutError::Timeout)) {
            return;
        }
        let current = budget
            .lock()
            .map(|budget| budget.is_current(generation))
            .unwrap_or(false);
        if current {
            fire();
        }
    });
    RetryGuard {
        stop,
        thread: Some(thread),
    }
}

pub(crate) fn cancel_pending(state: &AppState) {
    let mut budget = state.retry_budget.lock().ok();
    if let Some(budget) = budget.as_mut() {
        budget.cancel();
    }
    state.scan_coordinator.cancel_all();
    let previous = state
        .scan_retry
        .lock()
        .ok()
        .and_then(|mut slot| slot.take());
    drop(budget);
    drop(previous);
}

#[cfg(test)]
fn replace_guard(state: &AppState, next: Option<RetryGuard>) {
    let previous = state
        .scan_retry
        .lock()
        .ok()
        .and_then(|mut slot| std::mem::replace(&mut *slot, next));
    drop(previous);
}

fn dispatch_retry(
    state: &AppState,
    generation: u64,
    run: impl FnOnce(ScanJob<ScanCommit>) + Send + 'static,
) {
    let submission = {
        let Ok(mut budget) = state.retry_budget.lock() else {
            return;
        };
        let Some(scope) = budget.take_scope(generation) else {
            return;
        };
        state
            .scan_coordinator
            .submit(SyncRequest::Watch(scope), false)
    };
    if let Submission::Start { job, .. } = submission {
        tauri::async_runtime::spawn_blocking(move || run(job));
    }
}

fn plan_retry(
    state: &AppState,
    cancelled: &Arc<AtomicBool>,
    scope: WatchScope,
) -> Option<(Duration, u64)> {
    let mut budget = state.retry_budget.lock().ok()?;
    if cancelled.load(Ordering::Relaxed) {
        return None;
    }
    budget.plan(scope, cancelled)
}

fn install_retry(
    state: &AppState,
    cancelled: &AtomicBool,
    delay: Duration,
    generation: u64,
    fire: impl FnOnce() + Send + 'static,
) -> bool {
    let previous = {
        let Ok(mut budget) = state.retry_budget.lock() else {
            return false;
        };
        if !budget.is_current(generation) {
            return false;
        }
        if cancelled.load(Ordering::Relaxed) {
            budget.cancel();
            return false;
        }
        let Ok(mut slot) = state.scan_retry.lock() else {
            return false;
        };
        slot.replace(schedule(&state.retry_budget, delay, generation, fire))
    };
    drop(previous);
    true
}

pub(super) fn after_scan(
    app: &tauri::AppHandle,
    job: &ScanJob<ScanCommit>,
    diagnostics: &CatalogDiagnostics,
) {
    let state = app.state::<AppState>();
    let request = job.request;
    let scope = match retry_decision(request, diagnostics) {
        RetryDecision::Preserve(scope) => {
            if let Ok(mut budget) = state.retry_budget.lock() {
                if !job.cancelled.load(Ordering::Relaxed) {
                    budget.update_pending(scope, &job.cancelled);
                }
            }
            return;
        }
        RetryDecision::Reset => {
            if let Ok(mut budget) = state.retry_budget.lock() {
                if !job.cancelled.load(Ordering::Relaxed) {
                    budget.reset();
                }
            }
            return;
        }
        RetryDecision::Schedule(scope) => scope,
    };
    let planned = plan_retry(state.inner(), &job.cancelled, scope);
    let Some((delay, generation)) = planned else {
        if !job.cancelled.load(Ordering::Relaxed)
            && state.retry_budget.lock().is_ok_and(|budget| {
                budget.attempts >= RETRY_DELAYS.len() && budget.pending.is_none()
            })
        {
            log::warn!(
                "Scan retry budget exhausted after {} attempts (request={request:?}): waiting for a manual refresh or a returning resource",
                RETRY_DELAYS.len()
            );
        }
        return;
    };
    let handle = app.clone();

    if install_retry(
        state.inner(),
        &job.cancelled,
        delay,
        generation,
        move || {
            let state = handle.state::<AppState>();
            let worker = handle.clone();
            dispatch_retry(state.inner(), generation, move |job| {
                log::info!("Scan retry firing for {:?}", job.request);
                process_scan_chain(&worker, job);
            });
        },
    ) {
        log::info!(
            "Scan retry scheduled in {}s for scope {scope:?} after request={request:?} (unreachable folders={})",
            delay.as_secs(),
            diagnostics.unreachable_folders
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::source::{SourceHealthState, SourceKey};
    use std::sync::atomic::AtomicUsize;

    fn health(key: &str, error: Option<SourceErrorKind>) -> SourceHealth {
        SourceHealth {
            key: SourceKey(key.into()),
            state: if error.is_some() {
                SourceHealthState::Stale
            } else {
                SourceHealthState::Fresh
            },
            last_attempt_at: Some(1),
            last_success_at: Some(1),
            consecutive_failures: 0,
            last_duration_ms: Some(1),
            last_error: error,
            record_count: 0,
        }
    }

    fn diagnostics(sources: Vec<SourceHealth>, unreachable_folders: usize) -> CatalogDiagnostics {
        CatalogDiagnostics {
            sources,
            unreachable_folders,
            ..CatalogDiagnostics::default()
        }
    }

    #[test]
    fn unrelated_success_preserves_pending_and_exhausted_retry_budget() {
        let failure = diagnostics(
            vec![
                health("portable", Some(SourceErrorKind::TimedOut)),
                health("registry", None),
            ],
            1,
        );
        let mut budget = RetryBudget::default();
        for delay in RETRY_DELAYS {
            assert_eq!(
                retry_decision(SyncRequest::Watch(WatchScope::PORTABLE), &failure),
                RetryDecision::Schedule(WatchScope::PORTABLE)
            );
            let (actual, generation) = budget.next_delay().unwrap();
            assert_eq!(actual, delay);
            assert_eq!(
                retry_decision(SyncRequest::Watch(WatchScope::REGISTRY), &failure),
                RetryDecision::Preserve(WatchScope::PORTABLE)
            );
            assert!(budget.is_current(generation));
        }
        assert!(budget.next_delay().is_none());
        assert_eq!(
            retry_decision(SyncRequest::Watch(WatchScope::REGISTRY), &failure),
            RetryDecision::Preserve(WatchScope::PORTABLE)
        );
        assert!(budget.next_delay().is_none());
        assert_eq!(
            retry_decision(
                SyncRequest::Watch(WatchScope::PORTABLE),
                &diagnostics(vec![health("portable", None), health("registry", None),], 0)
            ),
            RetryDecision::Reset
        );
    }

    #[test]
    fn only_a_transient_failure_or_an_unreachable_folder_asks_for_a_retry() {
        assert_eq!(
            transient_scope(&diagnostics(vec![health("start-apps", None)], 0)),
            None
        );
        assert_eq!(
            transient_scope(&diagnostics(
                vec![health("start-apps", Some(SourceErrorKind::Cancelled))],
                0
            )),
            None,
            "a cancelled stage is the user's decision, not a transient failure"
        );
        assert_eq!(
            transient_scope(&diagnostics(
                vec![health("portable", Some(SourceErrorKind::EntryLimit))],
                0
            )),
            None,
            "a bound that was hit will be hit again"
        );
        assert_eq!(
            transient_scope(&diagnostics(
                vec![health("start-apps", Some(SourceErrorKind::ProviderFailed))],
                0
            )),
            Some(WatchScope::REGISTRY)
        );
        assert_eq!(
            transient_scope(&diagnostics(
                vec![health("start-menu", Some(SourceErrorKind::TimedOut))],
                0
            )),
            Some(WatchScope::START_MENU)
        );
        assert_eq!(
            transient_scope(&diagnostics(vec![], 2)),
            Some(WatchScope::PORTABLE)
        );
        assert_eq!(
            transient_scope(&diagnostics(
                vec![health("steam", Some(SourceErrorKind::ProviderFailed))],
                0
            )),
            Some(WatchScope::ALL)
        );
    }

    #[test]
    fn several_failed_sources_share_one_retry_scope() {
        let scope = transient_scope(&diagnostics(
            vec![
                health("start-menu", Some(SourceErrorKind::TimedOut)),
                health("registry", Some(SourceErrorKind::ProviderFailed)),
            ],
            1,
        ))
        .expect("a scope");

        assert!(scope.contains(WatchScope::START_MENU));
        assert!(scope.contains(WatchScope::REGISTRY));
        assert!(scope.contains(WatchScope::PORTABLE));
    }

    #[test]
    fn the_budget_allows_three_attempts_with_growing_delays_then_waits_for_a_success() {
        let mut budget = RetryBudget::default();

        let delays = (0..5)
            .map(|_| budget.next_delay().map(|(delay, _)| delay))
            .collect::<Vec<_>>();

        assert_eq!(
            delays,
            vec![
                Some(Duration::from_secs(5)),
                Some(Duration::from_secs(20)),
                Some(Duration::from_secs(60)),
                None,
                None
            ]
        );
        budget.reset();
        assert_eq!(budget.attempts(), 0);
        assert_eq!(
            budget.next_delay().map(|(delay, _)| delay),
            Some(Duration::from_secs(5))
        );
    }

    #[test]
    fn a_reset_or_a_cancel_invalidates_the_attempt_that_was_planned() {
        let mut budget = RetryBudget::default();
        let (_, generation) = budget.next_delay().expect("an attempt");
        assert!(budget.is_current(generation));

        budget.cancel();
        assert!(!budget.is_current(generation));

        let (_, next) = budget.next_delay().expect("an attempt");
        budget.reset();
        assert!(!budget.is_current(next));
    }

    #[test]
    fn a_scheduled_retry_fires_once_after_its_delay_while_its_generation_is_current() {
        let budget = Arc::new(Mutex::new(RetryBudget::default()));
        let (_, generation) = budget.lock().unwrap().next_delay().unwrap();
        let fired = Arc::new(AtomicUsize::new(0));
        let counter = Arc::clone(&fired);

        let mut guard = schedule(&budget, Duration::from_millis(20), generation, move || {
            counter.fetch_add(1, Ordering::SeqCst);
        });
        drop(guard.thread.take().map(|thread| thread.join()));

        assert_eq!(fired.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn a_retry_whose_generation_was_superseded_does_not_fire() {
        let budget = Arc::new(Mutex::new(RetryBudget::default()));
        let (_, generation) = budget.lock().unwrap().next_delay().unwrap();
        let fired = Arc::new(AtomicUsize::new(0));
        let counter = Arc::clone(&fired);
        budget.lock().unwrap().reset();

        let mut guard = schedule(&budget, Duration::from_millis(20), generation, move || {
            counter.fetch_add(1, Ordering::SeqCst);
        });
        drop(guard.thread.take().map(|thread| thread.join()));

        assert_eq!(fired.load(Ordering::SeqCst), 0);
    }

    #[test]
    fn dropping_the_guard_stops_a_pending_retry_before_it_fires() {
        let budget = Arc::new(Mutex::new(RetryBudget::default()));
        let (_, generation) = budget.lock().unwrap().next_delay().unwrap();
        let fired = Arc::new(AtomicUsize::new(0));
        let counter = Arc::clone(&fired);
        let started = std::time::Instant::now();

        let guard = schedule(&budget, Duration::from_secs(30), generation, move || {
            counter.fetch_add(1, Ordering::SeqCst);
        });
        drop(guard);

        assert_eq!(fired.load(Ordering::SeqCst), 0);
        assert!(
            started.elapsed() < Duration::from_secs(5),
            "the drop must not wait out the delay"
        );
    }

    #[test]
    fn retry_dispatch_coalesces_with_a_running_scan() {
        let state = AppState::default();
        let Submission::Start { job, .. } = state
            .scan_coordinator
            .submit(SyncRequest::Watch(WatchScope::PORTABLE), false)
        else {
            panic!("first request must start");
        };
        let (_, generation) = plan_retry(
            &state,
            &Arc::new(AtomicBool::new(false)),
            WatchScope::REGISTRY,
        )
        .unwrap();
        dispatch_retry(&state, generation, |_| {
            panic!("a coalesced request must not spawn a separate worker");
        });
        let next = state
            .scan_coordinator
            .complete(job, Err(crate::error::AppError::ScanCancelled))
            .expect("retry must remain queued");
        assert_eq!(next.request, SyncRequest::Watch(WatchScope::REGISTRY));
        assert!(state
            .scan_coordinator
            .complete(next, Err(crate::error::AppError::ScanCancelled))
            .is_none());
    }

    #[test]
    fn retry_worker_can_replace_its_timer_without_joining_itself() {
        let state = Arc::new(AppState::default());
        let (_, generation) = plan_retry(
            &state,
            &Arc::new(AtomicBool::new(false)),
            WatchScope::PORTABLE,
        )
        .unwrap();
        let (installed, wait_installed) = mpsc::channel();
        let (finished, wait_finished) = mpsc::channel();
        let callback_state = Arc::clone(&state);
        let guard = schedule(&state.retry_budget, Duration::ZERO, generation, move || {
            wait_installed.recv().unwrap();
            let timer_id = std::thread::current().id();
            let worker_state = Arc::clone(&callback_state);
            dispatch_retry(&callback_state, generation, move |job| {
                let independent = std::thread::current().id() != timer_id;
                if independent {
                    replace_guard(&worker_state, None);
                }
                worker_state
                    .scan_coordinator
                    .complete(job, Err(crate::error::AppError::ScanCancelled));
                finished.send(independent).unwrap();
            });
        });
        replace_guard(&state, Some(guard));
        installed.send(()).unwrap();

        assert!(
            wait_finished.recv_timeout(Duration::from_secs(5)).unwrap(),
            "a retry scan ran on its own timer thread and would self-join"
        );
    }

    #[test]
    fn cancelling_retry_joins_only_the_timer_and_cancels_the_admitted_job() {
        let state = Arc::new(AppState::default());
        let (_, generation) = plan_retry(
            &state,
            &Arc::new(AtomicBool::new(false)),
            WatchScope::PORTABLE,
        )
        .unwrap();
        let (admitted, wait_admitted) = mpsc::channel();
        let (release, wait_release) = mpsc::channel();
        let (finished, wait_finished) = mpsc::channel();
        let callback_state = Arc::clone(&state);
        let guard = schedule(&state.retry_budget, Duration::ZERO, generation, move || {
            let worker_state = Arc::clone(&callback_state);
            dispatch_retry(&callback_state, generation, move |job| {
                admitted.send(()).unwrap();
                let _ = wait_release.recv_timeout(Duration::from_secs(10));
                let cancelled = job.cancelled.load(Ordering::Relaxed);
                worker_state
                    .scan_coordinator
                    .complete(job, Err(crate::error::AppError::ScanCancelled));
                finished.send(cancelled).unwrap();
            });
        });
        replace_guard(&state, Some(guard));
        wait_admitted.recv_timeout(Duration::from_secs(5)).unwrap();

        let (cancelled, wait_cancelled) = mpsc::channel();
        let cancel_state = Arc::clone(&state);
        let cancel = std::thread::spawn(move || {
            cancel_pending(&cancel_state);
            cancelled.send(()).unwrap();
        });
        let returned_without_waiting_for_scan = wait_cancelled.recv_timeout(Duration::from_secs(3));
        release.send(()).unwrap();
        cancel.join().unwrap();
        let job_was_cancelled = wait_finished.recv_timeout(Duration::from_secs(5)).unwrap();

        assert!(
            returned_without_waiting_for_scan.is_ok(),
            "cancelling the retry must not block until the scan returns"
        );
        assert!(
            job_was_cancelled,
            "the admitted retry job must be cancelled"
        );
    }

    #[test]
    fn cancelled_job_cannot_plan_a_retry_from_committed_diagnostics() {
        let state = AppState::default();
        let Submission::Start { job, .. } =
            state.scan_coordinator.submit(SyncRequest::Refresh, false)
        else {
            panic!("first request must start");
        };
        cancel_pending(&state);
        assert!(job.cancelled.load(Ordering::Relaxed));

        assert!(plan_retry(&state, &job.cancelled, WatchScope::PORTABLE).is_none());
        assert_eq!(state.retry_budget.lock().unwrap().attempts(), 0);
    }

    #[test]
    fn cancelling_between_plan_and_installation_cannot_restore_the_timer() {
        let state = AppState::default();
        let (delay, generation) = plan_retry(
            &state,
            &Arc::new(AtomicBool::new(false)),
            WatchScope::PORTABLE,
        )
        .unwrap();
        cancel_pending(&state);

        let installed = install_retry(&state, &AtomicBool::new(false), delay, generation, || {});
        let had_guard = state.scan_retry.lock().unwrap().is_some();
        replace_guard(&state, None);
        assert!(!installed && !had_guard);
    }

    #[test]
    fn preempted_job_cannot_install_a_retry_it_already_planned() {
        let state = AppState::default();
        let cancelled = Arc::new(AtomicBool::new(false));
        let (delay, generation) = plan_retry(&state, &cancelled, WatchScope::PORTABLE).unwrap();
        cancelled.store(true, Ordering::Relaxed);

        assert!(!install_retry(&state, &cancelled, delay, generation, || {}));
        assert!(state.scan_retry.lock().unwrap().is_none());
    }

    #[test]
    fn retry_timer_that_passed_its_check_before_cancel_cannot_admit_a_job_after_cancel() {
        let state = AppState::default();
        let (_, generation) = plan_retry(
            &state,
            &Arc::new(AtomicBool::new(false)),
            WatchScope::PORTABLE,
        )
        .unwrap();
        assert!(state.retry_budget.lock().unwrap().is_current(generation));
        cancel_pending(&state);

        dispatch_retry(&state, generation, |_| {});
        let next = state.scan_coordinator.submit(SyncRequest::Refresh, false);
        assert!(matches!(next, Submission::Start { .. }));
    }

    #[test]
    fn a_failure_before_retry_dispatch_does_not_replace_the_pending_timer() {
        let state = AppState::default();
        let cancelled = Arc::new(AtomicBool::new(false));
        let union = WatchScope::PORTABLE.union(WatchScope::REGISTRY);
        for (index, expected_delay) in RETRY_DELAYS.into_iter().enumerate() {
            let (delay, generation) = plan_retry(&state, &cancelled, WatchScope::PORTABLE).unwrap();
            assert_eq!(delay, expected_delay);
            assert!(plan_retry(&state, &cancelled, union).is_none());
            assert!(plan_retry(&state, &cancelled, union).is_none());
            {
                let mut budget = state.retry_budget.lock().unwrap();
                assert!(budget.is_current(generation));
                assert_eq!(budget.attempts(), index);
                budget.update_pending(WatchScope::REGISTRY, &cancelled);
                assert_eq!(budget.take_scope(generation), Some(WatchScope::REGISTRY));
                assert_eq!(budget.take_scope(generation), None);
            }
        }
        assert!(plan_retry(&state, &cancelled, union).is_none());
        assert_eq!(
            state.retry_budget.lock().unwrap().attempts(),
            RETRY_DELAYS.len()
        );
    }
}
