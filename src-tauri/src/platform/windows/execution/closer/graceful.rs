use super::CloseOutcome;

pub(super) fn outcome(
    matched: &[Vec<usize>],
    unverified: &[bool],
    mut is_gone: impl FnMut(usize) -> bool,
) -> CloseOutcome {
    let mut outcome = CloseOutcome::default();
    for (index, before) in matched.iter().enumerate() {
        if unverified.get(index).copied().unwrap_or(false) {
            outcome.failed += 1;
        } else if before.is_empty() {
            outcome.not_running += 1;
        } else if before.iter().copied().all(&mut is_gone) {
            outcome.closed += 1;
        } else {
            outcome.failed += 1;
        }
    }
    outcome
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn refused_close_is_failed_and_finished_or_idle_targets_are_distinct() {
        assert_eq!(
            outcome(&[vec![1], vec![2], vec![]], &[], |id| id == 1),
            CloseOutcome {
                closed: 1,
                not_running: 1,
                failed: 1
            }
        );
    }

    #[test]
    fn a_new_process_is_not_an_original_survivor() {
        assert_eq!(outcome(&[vec![1]], &[], |instance| instance != 2).closed, 1);
    }

    #[test]
    fn inaccessible_original_process_is_not_a_success() {
        assert_eq!(outcome(&[vec![1]], &[], |_| false).failed, 1);
    }
}
