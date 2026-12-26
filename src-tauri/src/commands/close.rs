use super::is_valid_catalog_id;
use crate::app_state::AppState;
use crate::error::AppError;
use crate::platform::windows::closer;
use serde::Serialize;
use std::collections::{HashMap, HashSet};
#[cfg(test)]
use std::path::PathBuf;
use tauri::{Emitter, Manager};

mod protection;

const MAX_CLOSE_BATCH: usize = 32;
const MAX_CLOSE_REQUEST: usize = 256;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct CloseProgressPayload {
    stage: &'static str,
    running: usize,
    seconds_left: u64,
}

impl From<closer::CloseStage> for CloseProgressPayload {
    fn from(stage: closer::CloseStage) -> Self {
        match stage {
            closer::CloseStage::Asking { running } => Self {
                stage: "asking",
                running,
                seconds_left: 0,
            },
            closer::CloseStage::Waiting { seconds_left } => Self {
                stage: "waiting",
                running: 0,
                seconds_left,
            },
            closer::CloseStage::Terminating => Self {
                stage: "terminating",
                running: 0,
                seconds_left: 0,
            },
        }
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CloseAppsResponse {
    closed: usize,
    not_running: usize,
    unavailable: usize,
    blocked: usize,
    failed: usize,
}

#[derive(Debug, Default, PartialEq, Eq)]
struct CloseRequest {
    targets: Vec<crate::app_state::CloseTarget>,
    unavailable: usize,
    blocked: usize,
}

#[cfg(test)]
pub(super) fn response_sample() -> CloseAppsResponse {
    CloseAppsResponse {
        closed: 2,
        not_running: 1,
        unavailable: 0,
        blocked: 1,
        failed: 0,
    }
}

#[cfg(test)]
pub(super) fn progress_sample() -> serde_json::Value {
    serde_json::to_value(CloseProgressPayload::from(closer::CloseStage::Waiting {
        seconds_left: 3,
    }))
    .expect("the close progress payload serializes")
}

fn resolve_close_targets(
    state: &AppState,
    ids: Vec<String>,
    expected_identities: Option<&HashMap<String, String>>,
) -> Result<CloseRequest, AppError> {
    let stored = state
        .close_targets
        .lock()
        .map_err(|_| AppError::CloseDataUnavailable)?;
    let examined = ids.len().min(MAX_CLOSE_REQUEST);
    let mut seen = HashSet::with_capacity(examined);
    let mut request = CloseRequest {
        unavailable: ids.len().saturating_sub(examined),
        ..CloseRequest::default()
    };
    for id in ids.into_iter().take(examined) {
        if !seen.insert(id.clone()) {
            continue;
        }
        if !is_valid_catalog_id(&id) {
            request.unavailable += 1;
            continue;
        }
        match stored.get(&id) {
            Some(target)
                if !super::launch::matches_identity_witness(
                    &target.identity_witness,
                    target.volume_id.is_some(),
                    expected_identities
                        .and_then(|identities| identities.get(&id))
                        .map(String::as_str),
                ) =>
            {
                request.unavailable += 1
            }
            Some(target) if target.blocked => request.blocked += 1,
            Some(target) if request.targets.len() < MAX_CLOSE_BATCH => {
                request.targets.push(target.clone())
            }
            _ => request.unavailable += 1,
        }
    }
    Ok(request)
}

fn validated_close_targets(
    targets: Vec<crate::app_state::CloseTarget>,
    valid: impl Fn(&str, Option<&str>) -> bool,
) -> (Vec<closer::CloseTarget>, usize) {
    let mut unavailable = 0;
    let targets = targets
        .into_iter()
        .filter_map(|target| {
            if !valid(&target.path, target.volume_id.as_deref())
                || target
                    .install_root
                    .as_deref()
                    .is_some_and(|path| !valid(path, target.volume_id.as_deref()))
            {
                unavailable += 1;
                return None;
            }
            Some(protection::native_target(&target))
        })
        .collect();
    (targets, unavailable)
}

#[tauri::command]
pub(crate) async fn close_apps(
    app: tauri::AppHandle,
    ids: Vec<String>,
    allow_force: Option<bool>,
    expected_identities: Option<HashMap<String, String>>,
    protected_launches: Option<HashMap<String, String>>,
) -> Result<CloseAppsResponse, AppError> {
    let request = {
        let state = app.state::<AppState>();
        let mut request = resolve_close_targets(&state, ids, expected_identities.as_ref())?;
        protection::protect_launched_targets(&state, &mut request, protected_launches.as_ref())?;
        request
    };
    let targets = request.targets;
    let emitter = app.clone();
    let outcome = super::run_blocking("Application close", move || {
        let valid = super::launch::volume_validator();
        let (targets, unavailable) =
            validated_close_targets(targets, |path, volume| valid(path, volume).is_ok());
        let outcome = closer::close_processes(&targets, allow_force.unwrap_or(false), |stage| {
            let _ = emitter.emit("close://progress", CloseProgressPayload::from(stage));
        });
        (outcome, unavailable)
    })
    .await?;
    let (outcome, unavailable) = outcome;
    Ok(CloseAppsResponse {
        closed: outcome.closed,
        not_running: outcome.not_running,
        unavailable: request.unavailable + unavailable,
        blocked: request.blocked,
        failed: outcome.failed,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::app_state::{cached_app, remember_catalog};
    use crate::commands::MAX_CATALOG_ID_LENGTH;

    fn executables(request: &CloseRequest) -> Vec<PathBuf> {
        request
            .targets
            .iter()
            .map(|target| PathBuf::from(&target.path))
            .collect()
    }

    fn state_with(ids: &[&str]) -> AppState {
        let apps = ids
            .iter()
            .map(|id| {
                let mut app = cached_app("Editor", &format!(r"C:\{id}.exe"));
                app.id = (*id).into();
                app
            })
            .collect::<Vec<_>>();
        let state = AppState::default();
        remember_catalog(&state, &apps);
        state
    }

    #[test]
    fn resolves_known_catalog_ids_to_their_executables() {
        let state = state_with(&["editor", "player"]);

        let request =
            resolve_close_targets(&state, vec!["editor".into(), "player".into()], None).unwrap();

        assert_eq!(
            executables(&request),
            vec![
                PathBuf::from(r"C:\editor.exe"),
                PathBuf::from(r"C:\player.exe")
            ]
        );
        assert_eq!(request.unavailable, 0);
        assert_eq!(request.blocked, 0);
    }

    #[test]
    fn counts_invalid_and_unknown_ids_as_unavailable_without_looking_them_up() {
        let state = state_with(&["editor"]);
        let oversized = "x".repeat(MAX_CATALOG_ID_LENGTH + 1);

        let request = resolve_close_targets(
            &state,
            vec![oversized, "   ".into(), "missing".into()],
            None,
        )
        .unwrap();

        assert!(request.targets.is_empty());
        assert_eq!(request.unavailable, 3);
        assert_eq!(request.blocked, 0);
    }

    #[test]
    fn resolves_a_repeated_id_once_without_calling_it_unavailable() {
        let state = state_with(&["editor"]);

        let request =
            resolve_close_targets(&state, vec!["editor".into(), "editor".into()], None).unwrap();

        assert_eq!(executables(&request), vec![PathBuf::from(r"C:\editor.exe")]);
        assert_eq!(request.unavailable, 0);
    }

    #[test]
    fn bounds_the_batch_and_reports_the_remainder() {
        let ids = (0..MAX_CLOSE_BATCH + 3)
            .map(|index| format!("app-{index}"))
            .collect::<Vec<_>>();
        let state = state_with(&ids.iter().map(String::as_str).collect::<Vec<_>>());

        let request = resolve_close_targets(&state, ids, None).unwrap();

        assert_eq!(request.targets.len(), MAX_CLOSE_BATCH);
        assert_eq!(request.unavailable, 3);
    }

    #[test]
    fn an_oversized_request_is_counted_without_examining_every_id() {
        let state = state_with(&["editor"]);
        let mut ids = vec!["editor".to_string()];
        ids.extend((0..MAX_CLOSE_REQUEST * 4).map(|index| format!("missing-{index}")));

        let request = resolve_close_targets(&state, ids, None).unwrap();

        assert_eq!(executables(&request), vec![PathBuf::from(r"C:\editor.exe")]);
        assert_eq!(request.unavailable, MAX_CLOSE_REQUEST * 4);
    }

    #[test]
    fn a_process_that_would_end_windows_is_refused_and_counted_apart() {
        let mut editor = cached_app("Editor", r"C:\Editor\editor.exe");
        editor.id = "editor".into();
        let mut security = cached_app("Local Security Authority", r"C:\Windows\System32\lsass.exe");
        security.id = "lsass".into();
        let state = AppState::default();
        remember_catalog(&state, &[editor, security]);

        let request =
            resolve_close_targets(&state, vec!["lsass".into(), "editor".into()], None).unwrap();

        assert_eq!(request.blocked, 1);
        assert_eq!(request.unavailable, 0);
        assert_eq!(
            executables(&request),
            vec![PathBuf::from(r"C:\Editor\editor.exe")]
        );
    }

    #[test]
    fn does_not_close_a_reused_catalog_id_without_its_current_witness() {
        let state = AppState::default();
        let mut app = cached_app("Portable", r"F:\Tools\tool.exe");
        app.id = "portable".into();
        app.preference_identity = Some("identity:same".into());
        app.volume_id = Some("87654321".into());
        remember_catalog(&state, &[app]);
        let stale = HashMap::from([("portable".into(), "12345678|identity:same".into())]);
        let current = HashMap::from([("portable".into(), "87654321|identity:same".into())]);

        let request = resolve_close_targets(&state, vec!["portable".into()], Some(&stale)).unwrap();
        assert_eq!(request.unavailable, 1);
        assert!(request.targets.is_empty());
        let request = resolve_close_targets(&state, vec!["portable".into()], None).unwrap();
        assert_eq!(request.unavailable, 1);
        assert!(request.targets.is_empty());
        let request =
            resolve_close_targets(&state, vec!["portable".into()], Some(&current)).unwrap();
        assert_eq!(request.targets.len(), 1);
    }

    #[test]
    fn a_process_that_would_end_the_desktop_session_is_refused() {
        let mut explorer = cached_app("Проводник", r"C:\Windows\explorer.exe");
        explorer.id = "explorer".into();
        let state = AppState::default();
        remember_catalog(&state, &[explorer]);

        let request = resolve_close_targets(&state, vec!["explorer".into()], None).unwrap();

        assert_eq!(request.blocked, 1);
        assert!(request.targets.is_empty());
    }
}

#[test]
fn close_targets_keep_volume_identity_and_reject_a_reused_drive() {
    let state = AppState::default();
    let mut app = crate::app_state::cached_app("Portable", r"Q:\Portable\app.exe");
    app.id = "portable".into();
    app.volume_id = Some("12345678".into());
    crate::app_state::remember_catalog(&state, &[app]);
    let expected = HashMap::from([("portable".into(), "12345678|portable".into())]);
    let request = resolve_close_targets(&state, vec!["portable".into()], Some(&expected)).unwrap();
    let (targets, unavailable) = validated_close_targets(request.targets, |_, volume| {
        assert_eq!(volume, Some("12345678"));
        false
    });
    assert!(targets.is_empty());
    assert_eq!(unavailable, 1);
}
