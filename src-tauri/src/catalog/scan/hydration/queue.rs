use std::collections::{HashSet, VecDeque};

#[derive(Default)]
pub(crate) struct HydrationQueue {
    owner: (u64, u64),
    foreground: VecDeque<String>,
    background: VecDeque<String>,
    queued: HashSet<String>,
    running: bool,
}

impl HydrationQueue {
    pub(crate) fn enqueue(
        &mut self,
        owner: (u64, u64),
        ids: impl IntoIterator<Item = String>,
        priority: bool,
    ) -> bool {
        if owner < self.owner {
            return false;
        }
        if self.owner != owner {
            self.owner = owner;
            self.foreground.clear();
            self.background.clear();
            self.queued.clear();
            self.running = false;
        }
        let mut newest_first = VecDeque::new();
        for id in ids {
            if !self.queued.insert(id.clone()) {
                if priority {
                    let was_background = self.background.iter().any(|queued| queued == &id);
                    self.background.retain(|queued| queued != &id);
                    if was_background && !self.foreground.iter().any(|queued| queued == &id) {
                        newest_first.push_back(id);
                    }
                }
                continue;
            }
            if priority {
                newest_first.push_back(id);
            } else {
                self.background.push_back(id);
            }
        }
        while let Some(id) = newest_first.pop_back() {
            self.foreground.push_front(id);
        }
        if self.running || self.queued.is_empty() {
            false
        } else {
            self.running = true;
            true
        }
    }

    pub(crate) fn pop(&mut self, owner: (u64, u64)) -> Option<String> {
        if self.owner != owner {
            return None;
        }
        self.foreground
            .pop_front()
            .or_else(|| self.background.pop_front())
    }

    pub(crate) fn complete(&mut self, owner: (u64, u64), id: &str) {
        if self.owner == owner {
            self.queued.remove(id);
        }
    }

    pub(crate) fn finish_if_idle(&mut self, owner: (u64, u64)) -> bool {
        if self.owner != owner {
            return true;
        }
        if !self.foreground.is_empty() || !self.background.is_empty() {
            return false;
        }
        self.running = false;
        true
    }

    pub(crate) fn abort(&mut self, owner: (u64, u64)) {
        if self.owner == owner {
            self.running = false;
            self.foreground.clear();
            self.background.clear();
            self.queued.clear();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn queue_prioritizes_visible_ids_and_deduplicates_requests() {
        let mut queue = HydrationQueue::default();
        assert!(queue.enqueue((1, 0), ["a".into(), "b".into(), "c".into()], false));
        assert!(!queue.enqueue((1, 0), ["c".into(), "b".into()], true));
        assert_eq!(queue.pop((1, 0)).as_deref(), Some("c"));
        queue.complete((1, 0), "c");
        assert_eq!(queue.pop((1, 0)).as_deref(), Some("b"));
        queue.complete((1, 0), "b");
        assert_eq!(queue.pop((1, 0)).as_deref(), Some("a"));
    }

    #[test]
    fn new_generation_discards_stale_hydration_work() {
        let mut queue = HydrationQueue::default();
        assert!(queue.enqueue((1, 0), ["old".into()], false));
        assert!(queue.enqueue((2, 0), ["new".into()], true));
        assert_eq!(queue.pop((1, 0)), None);
        assert_eq!(queue.pop((2, 0)).as_deref(), Some("new"));
    }

    #[test]
    fn the_newest_visible_request_is_served_before_an_older_one() {
        let mut queue = HydrationQueue::default();
        assert!(queue.enqueue((1, 0), ["a".into(), "b".into()], true));
        assert!(!queue.enqueue((1, 0), ["c".into(), "d".into()], true));

        assert_eq!(queue.pop((1, 0)).as_deref(), Some("c"));
        assert_eq!(queue.pop((1, 0)).as_deref(), Some("d"));
        assert_eq!(queue.pop((1, 0)).as_deref(), Some("a"));
        assert_eq!(queue.pop((1, 0)).as_deref(), Some("b"));
    }

    #[test]
    fn visible_request_does_not_duplicate_an_in_flight_id() {
        let mut queue = HydrationQueue::default();
        assert!(queue.enqueue((1, 0), ["app".into()], false));
        assert_eq!(queue.pop((1, 0)).as_deref(), Some("app"));
        assert!(!queue.enqueue((1, 0), ["app".into()], true));
        queue.complete((1, 0), "app");
        assert_eq!(queue.pop((1, 0)), None);
    }

    #[test]
    fn late_older_request_cannot_replace_newer_generation() {
        let mut queue = HydrationQueue::default();
        assert!(queue.enqueue((2, 0), ["new".into()], true));
        assert!(!queue.enqueue((1, 0), ["old".into()], true));
        assert_eq!(queue.pop((2, 0)).as_deref(), Some("new"));
    }

    #[test]
    fn failed_worker_releases_queue_but_cannot_abort_newer_generation() {
        let mut queue = HydrationQueue::default();
        assert!(queue.enqueue((1, 0), ["a".into()], false));
        queue.abort((1, 0));
        assert!(queue.enqueue((1, 0), ["a".into()], true));
        assert!(queue.enqueue((2, 0), ["b".into()], true));
        queue.abort((1, 0));
        assert_eq!(queue.pop((2, 0)).as_deref(), Some("b"));
    }
    #[test]
    fn a_request_arriving_during_finalization_keeps_worker_alive() {
        let mut queue = HydrationQueue::default();
        assert!(queue.enqueue((1, 0), ["a".into()], true));
        assert_eq!(queue.pop((1, 0)).as_deref(), Some("a"));
        queue.complete((1, 0), "a");
        assert_eq!(queue.pop((1, 0)), None);
        assert!(!queue.enqueue((1, 0), ["b".into()], true));
        assert!(!queue.finish_if_idle((1, 0)));
        assert_eq!(queue.pop((1, 0)).as_deref(), Some("b"));
    }
    #[test]
    fn regression_old_worker_cannot_abort_same_generation_after_cache_epoch_changes() {
        let mut queue = HydrationQueue::default();
        assert!(queue.enqueue((7, 0), ["old".into()], false));
        assert_eq!(queue.pop((7, 0)).as_deref(), Some("old"));
        assert!(queue.enqueue((7, 1), ["new".into()], true));
        queue.complete((7, 0), "new");
        queue.abort((7, 0));
        assert!(!queue.enqueue((7, 0), ["stale".into()], true));
        assert_eq!(queue.pop((7, 1)).as_deref(), Some("new"));
        assert!(!queue.enqueue((7, 1), ["new".into()], true));
        assert_eq!(queue.pop((7, 1)), None);
    }
}
