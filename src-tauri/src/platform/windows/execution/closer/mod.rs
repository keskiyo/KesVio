mod capture;
mod finish;
mod frames;
mod graceful;
mod identity;
mod processes;

pub(crate) use identity::{exclusively_owned_roots, targets_overlap, CloseTarget};

use finish::finish;
use identity::is_instance_of;
use processes::{running_images, ProcessStatus};
use std::collections::HashSet;

const GRACE_SECONDS: u64 = 5;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum CloseStage {
    Asking { running: usize },
    Waiting { seconds_left: u64 },
    Terminating,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) struct CloseOutcome {
    pub(crate) closed: usize,
    pub(crate) not_running: usize,
    pub(crate) failed: usize,
}

fn processes_of<'a>(
    target: &CloseTarget,
    running: impl Iterator<Item = (usize, &'a str)>,
) -> Vec<usize> {
    running
        .filter(|(_, image)| is_instance_of(image, target))
        .map(|(index, _)| index)
        .collect()
}

fn unverified_targets(targets: &[CloseTarget], images: &[String]) -> Vec<bool> {
    targets
        .iter()
        .map(|target| {
            let exact = CloseTarget::new(target.executable.clone(), None);
            images.iter().any(|image| is_instance_of(image, &exact))
        })
        .collect()
}

pub(crate) fn close_processes(
    targets: &[CloseTarget],
    allow_force: bool,
    progress: impl Fn(CloseStage),
) -> CloseOutcome {
    if targets.is_empty() {
        return CloseOutcome::default();
    }
    let Some(snapshot) = running_images() else {
        return CloseOutcome {
            failed: targets.len(),
            ..Default::default()
        };
    };
    let unverified = unverified_targets(targets, &snapshot.unverifiable_images);
    let running = snapshot.processes;
    let matched: Vec<Vec<usize>> = targets
        .iter()
        .map(|target| {
            processes_of(
                target,
                running
                    .iter()
                    .enumerate()
                    .map(|(index, process)| (index, process.image.as_str())),
            )
        })
        .collect();
    let mut live: HashSet<u32> = matched
        .iter()
        .flatten()
        .filter_map(|&index| running.get(index))
        .filter(|process| process.status() == ProcessStatus::Running)
        .map(|process| process.pid)
        .collect();
    if live.is_empty() {
        return graceful::outcome(&matched, &unverified, |index| {
            running[index].status() == ProcessStatus::Gone
        });
    }
    progress(CloseStage::Asking {
        running: matched.iter().filter(|pids| !pids.is_empty()).count(),
    });
    let selected: Vec<_> = running
        .iter()
        .filter(|process| live.contains(&process.pid))
        .collect();
    for window in frames::windows_of(live.clone()) {
        live.retain(|pid| {
            selected
                .iter()
                .any(|process| process.pid == *pid && process.status() == ProcessStatus::Running)
        });
        frames::ask_to_close(window, &live);
    }
    for seconds_left in (1..=GRACE_SECONDS).rev() {
        progress(CloseStage::Waiting { seconds_left });
        std::thread::sleep(std::time::Duration::from_secs(1));
    }
    let status = |index| {
        running
            .get(index)
            .map_or(ProcessStatus::Unknown, processes::ObservedProcess::status)
    };
    if allow_force {
        progress(CloseStage::Terminating);
        finish(&matched, &unverified, status, |index| {
            running
                .get(index)
                .is_some_and(processes::ObservedProcess::terminate)
        })
    } else {
        graceful::outcome(&matched, &unverified, |index| {
            status(index) == ProcessStatus::Gone
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;
    use std::path::{Path, PathBuf};

    fn target(executable: &str) -> CloseTarget {
        let path = PathBuf::from(executable);
        let root = path.parent().map(Path::to_path_buf);
        CloseTarget::new(path, root)
    }

    #[test]
    fn reports_nothing_for_an_empty_request() {
        assert_eq!(close_processes(&[], false, |_| {}), CloseOutcome::default());
    }

    #[test]
    fn an_idle_target_reports_no_stages() {
        let stages = Cell::new(0);

        close_processes(
            &[target(r"C:\Nowhere\this-executable-does-not-exist.exe")],
            false,
            |_| stages.set(stages.get() + 1),
        );

        assert_eq!(stages.get(), 0);
    }

    #[test]
    fn reports_targets_that_are_not_running() {
        let outcome = close_processes(
            &[
                target(r"C:\Nowhere\this-executable-does-not-exist.exe"),
                target(r"C:\Nowhere\neither-does-this-one.exe"),
            ],
            false,
            |_| {},
        );

        assert_eq!(
            outcome,
            CloseOutcome {
                closed: 0,
                not_running: 2,
                failed: 0,
            }
        );
    }

    #[test]
    fn unverifiable_images_are_associated_only_by_exact_executable() {
        let targets = [
            target(r"C:\Apps\Tool.exe"),
            target(r"C:\Elsewhere\Tool.exe"),
            target(r"C:\Apps\Helper.exe"),
        ];
        let images = [r"c:\apps\TOOL.exe".to_owned()];
        assert_eq!(
            unverified_targets(&targets, &images),
            vec![true, false, false]
        );
        assert_eq!(unverified_targets(&targets, &[]), vec![false, false, false]);
        assert_eq!(
            graceful::outcome(
                &[vec![], vec![], vec![]],
                &unverified_targets(&targets, &images),
                |_| unreachable!()
            ),
            CloseOutcome {
                closed: 0,
                not_running: 2,
                failed: 1
            }
        );
    }

    #[test]
    fn selects_all_processes_in_the_requested_installation_root() {
        let running = [
            (10, r"C:\Apps\Editor\editor.exe".to_string()),
            (11, r"c:\apps\editor\EDITOR.EXE".to_string()),
            (12, r"C:\Apps\Editor\updater.exe".to_string()),
        ];

        assert_eq!(
            processes_of(
                &target(r"C:\Apps\Editor\editor.exe"),
                running.iter().map(|(pid, image)| (*pid, image.as_str()))
            ),
            vec![10, 11, 12]
        );
    }

    #[test]
    fn selects_launcher_replacements_in_the_same_installation_root() {
        let running = [
            (10, r"D:\Games\Battle.net\Battle.net.exe".to_string()),
            (11, r"D:\Games\Battle.net\Agent.exe".to_string()),
            (12, r"D:\Games\Other\Battle.net.exe".to_string()),
        ];

        assert_eq!(
            processes_of(
                &target(r"D:\Games\Battle.net\Battle.net Launcher.exe"),
                running.iter().map(|(pid, image)| (*pid, image.as_str()))
            ),
            vec![10, 11]
        );
    }

    #[test]
    fn selects_the_processes_of_an_application_that_updated_itself() {
        let chat = CloseTarget::new(
            PathBuf::from(r"C:\Program Files\WindowsApps\Vendor.App_1.0.0.0_x64__abc\app\Chat.exe"),
            Some(PathBuf::from(
                r"C:\Program Files\WindowsApps\Vendor.App_1.0.0.0_x64__abc",
            )),
        );
        let running = [
            (
                20,
                r"C:\Program Files\WindowsApps\Vendor.App_2.5.9.0_x64__abc\app\Chat.exe"
                    .to_string(),
            ),
            (
                21,
                r"C:\Program Files\WindowsApps\Other.App_2.5.9.0_x64__zzz\app\Chat.exe".to_string(),
            ),
        ];

        assert_eq!(
            processes_of(
                &chat,
                running.iter().map(|(pid, image)| (*pid, image.as_str()))
            ),
            vec![20]
        );
    }
}
