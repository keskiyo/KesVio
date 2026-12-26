use super::stage_log;
use crate::catalog::sync::health::SourceOutcome;
use crate::catalog::sync::scan_control::StageStop;
use crate::catalog::sync::scan_steps::StepTracker;
use crate::catalog::{self, AppInfo, ScanProgress};
use std::path::PathBuf;
use std::time::Instant;

pub(super) struct SteamSources {
    pub apps: Option<Vec<AppInfo>>,
    pub libraries: Vec<PathBuf>,
    pub outcome: SourceOutcome,
}

pub(super) fn scan(
    previous: &[AppInfo],
    progress: &impl Fn(ScanProgress),
    is_cancelled: &(impl Fn() -> bool + Sync),
    steps: &StepTracker,
) -> SteamSources {
    stage_log::starting("steam");
    steps.mark("steam", "installed libraries");
    let started_at = Instant::now();
    let (libraries, discovered_complete) = catalog::steam::installed_libraries(previous);
    scan_discovered(
        libraries,
        discovered_complete,
        started_at,
        progress,
        is_cancelled,
        steps,
    )
}

fn scan_discovered(
    libraries: Vec<PathBuf>,
    discovered_complete: bool,
    started_at: Instant,
    progress: &impl Fn(ScanProgress),
    is_cancelled: &(impl Fn() -> bool + Sync),
    steps: &StepTracker,
) -> SteamSources {
    let mut apps = Vec::new();
    let mut cancelled = is_cancelled();
    let mut complete = discovered_complete;
    progress(ScanProgress {
        stage: "Steam libraries".into(),
        location: None,
        completed_roots: 0,
        total_roots: libraries.len(),
    });
    for (index, library) in libraries.iter().filter(|_| discovered_complete).enumerate() {
        if is_cancelled() {
            cancelled = true;
            break;
        }
        steps.mark("steam", &library.to_string_lossy());
        let scan = catalog::steam::scan_library(library);
        complete &= scan.complete;
        apps.extend(scan.games.into_iter().map(catalog::steam_app));
        progress(ScanProgress {
            stage: "Steam libraries".into(),
            location: Some(library.to_string_lossy().into_owned()),
            completed_roots: index + 1,
            total_roots: libraries.len(),
        });
    }
    let replaced = !cancelled && complete;
    let outcome = SourceOutcome {
        key: "steam",
        stop: cancelled.then_some(StageStop::Cancelled),
        answered: complete,
        replaced,
        records: apps.len(),
        duration: started_at.elapsed(),
    };
    stage_log::finished(&outcome);
    SteamSources {
        apps: replaced.then_some(apps),
        libraries,
        outcome,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::source::{merge_sources, SourceKey, SourceSnapshot};

    #[test]
    fn malformed_game_manifest_does_not_replace_the_last_known_steam_inventory() {
        let library = tempfile::tempdir().unwrap();
        let steamapps = library.path().join("steamapps");
        std::fs::create_dir_all(&steamapps).unwrap();
        let manifest = steamapps.join("appmanifest_1.acf");
        std::fs::write(
            &manifest,
            r#""AppState" { "appid" "1" "name" "Known game" "installdir" "KnownGame" }"#,
        )
        .unwrap();
        let scan = || {
            scan_discovered(
                vec![library.path().to_path_buf()],
                true,
                Instant::now(),
                &|_| {},
                &|| false,
                &StepTracker::default(),
            )
        };
        let initial = scan();
        assert!(initial.outcome.replaced);
        let saved = initial.apps.unwrap();
        std::fs::write(
            &manifest,
            r#""AppState" { "appid" "1" "name" " " "installdir" "KnownGame" }"#,
        )
        .unwrap();
        let partial = scan();
        assert!(!partial.outcome.replaced);
        assert!(partial.apps.is_none());
        let previous = SourceSnapshot {
            key: SourceKey("steam".into()),
            fingerprint: None,
            apps: saved.clone(),
            health: None,
        };
        let updates = partial
            .apps
            .into_iter()
            .map(|apps| SourceSnapshot {
                key: SourceKey("steam".into()),
                fingerprint: None,
                apps,
                health: None,
            })
            .collect();
        let merged = merge_sources(vec![previous], updates);
        assert_eq!(merged.apps, saved);
    }
}
