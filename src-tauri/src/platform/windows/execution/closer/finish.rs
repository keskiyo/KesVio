use super::graceful;
use super::processes::ProcessStatus;
use super::CloseOutcome;
use std::collections::HashSet;

const TERMINATION_RECHECKS: usize = 4;
const TERMINATION_RECHECK_DELAY_MS: u64 = 250;

pub(super) fn finish(
    matched: &[Vec<usize>],
    unverified: &[bool],
    status: impl FnMut(usize) -> ProcessStatus,
    terminate_process: impl FnMut(usize) -> bool,
) -> CloseOutcome {
    finish_with_pause(matched, unverified, status, terminate_process, || {
        std::thread::sleep(std::time::Duration::from_millis(
            TERMINATION_RECHECK_DELAY_MS,
        ))
    })
}

fn finish_with_pause(
    matched: &[Vec<usize>],
    unverified: &[bool],
    mut status: impl FnMut(usize) -> ProcessStatus,
    mut terminate_process: impl FnMut(usize) -> bool,
    mut pause: impl FnMut(),
) -> CloseOutcome {
    let mut remaining: HashSet<usize> = matched.iter().flatten().copied().collect();
    for &instance in &remaining {
        if status(instance) == ProcessStatus::Running {
            terminate_process(instance);
        }
    }
    for attempt in 0..=TERMINATION_RECHECKS {
        remaining.retain(|instance| status(*instance) != ProcessStatus::Gone);
        if remaining.is_empty() {
            break;
        }
        if attempt < TERMINATION_RECHECKS {
            pause();
        }
    }
    graceful::outcome(matched, unverified, |instance| {
        !remaining.contains(&instance)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::{Cell, RefCell};
    use std::time::{Duration, Instant};

    #[test]
    fn report_only_images_do_not_expand_termination_or_claim_success() {
        let requests = RefCell::new(Vec::new());
        let outcome = finish_with_pause(
            &[vec![10], vec![], vec![]],
            &[true, true, false],
            |index| {
                assert_eq!(index, 10);
                if requests.borrow().is_empty() {
                    ProcessStatus::Running
                } else {
                    ProcessStatus::Gone
                }
            },
            |index| {
                requests.borrow_mut().push(index);
                true
            },
            || {},
        );
        assert_eq!(requests.into_inner(), vec![10]);
        assert_eq!(
            outcome,
            CloseOutcome {
                closed: 0,
                not_running: 1,
                failed: 2
            }
        );
    }

    #[test]
    fn only_original_processes_can_be_terminated() {
        let requests = RefCell::new(Vec::new());
        let outcome = finish_with_pause(
            &[vec![10], vec![]],
            &[],
            |instance| {
                if instance == 10 {
                    ProcessStatus::Gone
                } else {
                    ProcessStatus::Running
                }
            },
            |instance| {
                requests.borrow_mut().push(instance);
                true
            },
            || {},
        );
        assert!(requests.into_inner().is_empty());
        assert_eq!(outcome.closed, 1);
        assert_eq!(outcome.not_running, 1);
    }

    #[test]
    fn an_unobservable_original_process_does_not_count_as_closed() {
        let outcome = finish_with_pause(
            &[vec![10]],
            &[],
            |_| ProcessStatus::Unknown,
            |_| panic!("unobservable process must not be terminated"),
            || {},
        );
        assert_eq!(outcome.failed, 1);
        assert_eq!(outcome.closed, 0);
    }

    #[test]
    fn counts_a_target_with_no_processes_as_idle() {
        let outcome = finish(&[Vec::new()], &[], |_| unreachable!(), |_| unreachable!());
        assert_eq!(
            outcome,
            CloseOutcome {
                closed: 0,
                not_running: 1,
                failed: 0
            }
        );
    }

    #[test]
    fn counts_a_target_whose_processes_are_gone_as_closed() {
        let outcome = finish(
            &[vec![10]],
            &[],
            |_| ProcessStatus::Gone,
            |_| unreachable!(),
        );
        assert_eq!(
            outcome,
            CloseOutcome {
                closed: 1,
                not_running: 0,
                failed: 0
            }
        );
    }

    #[test]
    fn reports_a_process_that_survives_termination_as_failed() {
        let outcome = finish_with_pause(
            &[vec![10]],
            &[],
            |_| ProcessStatus::Running,
            |_| false,
            || {},
        );
        assert_eq!(outcome.failed, 1);
        assert_eq!(outcome.closed, 0);
    }

    #[test]
    fn rechecks_all_survivors_in_one_bounded_window() {
        let started_at = Instant::now();
        let outcome = finish(
            &[vec![10], vec![20]],
            &[],
            |_| ProcessStatus::Running,
            |_| false,
        );
        assert_eq!(outcome.failed, 2);
        assert!(started_at.elapsed() < Duration::from_millis(1500));
    }

    #[test]
    fn confirms_a_process_that_exits_after_the_first_probe() {
        let probes = Cell::new(0);
        let outcome = finish_with_pause(
            &[vec![10]],
            &[],
            |_| {
                probes.set(probes.get() + 1);
                if probes.get() > 2 {
                    ProcessStatus::Gone
                } else {
                    ProcessStatus::Running
                }
            },
            |_| false,
            || {},
        );
        assert_eq!(outcome.closed, 1);
    }

    #[test]
    fn each_original_instance_is_terminated_only_once() {
        let requests = RefCell::new(Vec::new());
        let outcome = finish_with_pause(
            &[vec![10], vec![10, 20], vec![]],
            &[],
            |id| {
                if requests.borrow().contains(&id) {
                    ProcessStatus::Gone
                } else {
                    ProcessStatus::Running
                }
            },
            |id| {
                requests.borrow_mut().push(id);
                true
            },
            || {},
        );
        let mut requested = requests.into_inner();
        requested.sort_unstable();
        assert_eq!(requested, vec![10, 20]);
        assert_eq!(outcome.closed, 2);
        assert_eq!(outcome.not_running, 1);
    }

    #[test]
    fn failed_termination_followed_by_denied_status_is_not_success() {
        let probes = Cell::new(0);
        let outcome = finish_with_pause(
            &[vec![10]],
            &[],
            |_| {
                probes.set(probes.get() + 1);
                if probes.get() == 1 {
                    ProcessStatus::Running
                } else {
                    ProcessStatus::Unknown
                }
            },
            |_| false,
            || {},
        );
        assert_eq!(outcome.failed, 1);
    }
}
