use super::is_valid_catalog_id;
use crate::app_state::{AppState, LaunchTarget};
use crate::error::AppError;
use crate::platform::windows::launcher::{self, ElevatedLaunchError};
use tauri::Manager;
mod feedback;
#[cfg(test)]
pub(super) use feedback::status_sample;

pub(super) fn resolve_launch_target(
    state: &AppState,
    id: &str,
    expected_identity: Option<&str>,
) -> Result<LaunchTarget, AppError> {
    if !is_valid_catalog_id(id) {
        return Err(AppError::LaunchUnavailable);
    }
    let stored = state
        .launch_targets
        .lock()
        .map_err(|_| AppError::LaunchDataUnavailable)?;
    stored
        .get(id)
        .filter(|target| {
            matches_identity_witness(
                &target.identity_witness,
                target.volume_id.is_some(),
                expected_identity,
            )
        })
        .cloned()
        .ok_or(AppError::LaunchUnavailable)
}

pub(super) fn matches_identity_witness(
    stored: &str,
    volume_bound: bool,
    expected: Option<&str>,
) -> bool {
    match expected {
        Some(expected) => expected.len() == stored.len() && expected == stored,
        None => !volume_bound,
    }
}

fn validate_target_volume_with(
    path: &str,
    volume_id: Option<&str>,
    mounted: &[crate::platform::windows::volumes::MountedVolume],
) -> Result<(), AppError> {
    if volume_id.is_none_or(|serial| {
        crate::catalog::volumes::folder_letter(path).is_some_and(|letter| {
            crate::catalog::volumes::unique_serial_at_letter(mounted, letter, serial)
        })
    }) {
        Ok(())
    } else {
        Err(AppError::LaunchUnavailable)
    }
}

pub(super) fn volume_validator() -> impl Fn(&str, Option<&str>) -> Result<(), AppError> {
    let mounted = std::sync::OnceLock::new();
    move |path, volume_id| {
        let volumes = if volume_id.is_some() {
            mounted
                .get_or_init(crate::platform::windows::volumes::mounted_volumes)
                .as_slice()
        } else {
            &[]
        };
        validate_target_volume_with(path, volume_id, volumes)
    }
}

pub(super) fn validate_volume(target: &LaunchTarget) -> Result<(), AppError> {
    volume_validator()(&target.path, target.volume_id.as_deref())
}

#[tauri::command]
pub(crate) async fn launch_app(
    app: tauri::AppHandle,
    id: String,
    request_id: Option<u32>,
    expected_identity: Option<String>,
) -> Result<(), AppError> {
    let launch_target =
        resolve_launch_target(&app.state::<AppState>(), &id, expected_identity.as_deref())?;
    let handle = tauri::async_runtime::spawn_blocking(move || {
        validate_volume(&launch_target)?;
        launcher::launch(
            launch_target.kind,
            &launch_target.path,
            launch_target.arguments.as_deref(),
        )
        .map_err(AppError::from)
    })
    .await
    .map_err(|error| AppError::Interrupted {
        context: "Application launch",
        source: error.to_string(),
    })??;
    feedback::watch(app, id, request_id, handle);
    Ok(())
}

fn elevated_launch_error(error: ElevatedLaunchError) -> AppError {
    match error {
        ElevatedLaunchError::Unsupported => AppError::LaunchUnavailable,
        ElevatedLaunchError::Cancelled => AppError::LaunchCancelled,
        ElevatedLaunchError::Failed(message) => AppError::Other(message),
    }
}

#[tauri::command]
pub(crate) async fn can_launch_elevated(
    app: tauri::AppHandle,
    id: String,
    expected_identity: Option<String>,
) -> Result<bool, AppError> {
    let launch_target =
        resolve_launch_target(&app.state::<AppState>(), &id, expected_identity.as_deref())?;
    tauri::async_runtime::spawn_blocking(move || {
        validate_volume(&launch_target).is_ok()
            && launcher::supports_elevated_launch(launch_target.kind, &launch_target.path)
    })
    .await
    .map_err(|error| AppError::Interrupted {
        context: "Elevation check",
        source: error.to_string(),
    })
}

#[tauri::command]
pub(crate) async fn launch_app_elevated(
    app: tauri::AppHandle,
    id: String,
    request_id: Option<u32>,
    expected_identity: Option<String>,
) -> Result<(), AppError> {
    let launch_target =
        resolve_launch_target(&app.state::<AppState>(), &id, expected_identity.as_deref())?;
    let handle = tauri::async_runtime::spawn_blocking(move || {
        validate_volume(&launch_target).map_err(|_| ElevatedLaunchError::Unsupported)?;
        launcher::launch_elevated(
            launch_target.kind,
            &launch_target.path,
            launch_target.arguments.as_deref(),
        )
    })
    .await
    .map_err(|error| AppError::Interrupted {
        context: "Elevated application launch",
        source: error.to_string(),
    })?
    .map_err(elevated_launch_error)?;
    feedback::watch(app, id, request_id, handle);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::app_state::{cached_app, remember_catalog};
    use crate::commands::MAX_CATALOG_ID_LENGTH;

    #[test]
    fn resolves_a_known_catalog_id_to_its_stored_target() {
        let state = AppState::default();
        let mut app = cached_app("Editor", r"C:\Editor.exe");
        app.id = "editor".into();
        remember_catalog(&state, &[app]);

        let target = resolve_launch_target(&state, "editor", None).unwrap();

        assert_eq!(target.path, r"C:\Editor.exe");
    }

    #[test]
    fn rejects_an_oversized_id_before_the_lookup() {
        let state = AppState::default();
        let mut app = cached_app("Editor", r"C:\Editor.exe");
        app.id = "x".repeat(MAX_CATALOG_ID_LENGTH + 1);
        remember_catalog(&state, &[app.clone()]);

        assert!(matches!(
            resolve_launch_target(&state, &app.id, None),
            Err(AppError::LaunchUnavailable)
        ));
    }

    #[test]
    fn accepts_an_id_at_the_length_limit() {
        let state = AppState::default();
        let mut app = cached_app("Editor", r"C:\Editor.exe");
        app.id = "я".repeat(MAX_CATALOG_ID_LENGTH);
        remember_catalog(&state, &[app.clone()]);

        assert!(resolve_launch_target(&state, &app.id, None).is_ok());
    }

    #[test]
    fn rejects_a_blank_id() {
        let state = AppState::default();

        assert!(matches!(
            resolve_launch_target(&state, "   ", None),
            Err(AppError::LaunchUnavailable)
        ));
    }

    #[test]
    fn elevated_launch_outcomes_map_to_stable_codes() {
        assert_eq!(
            elevated_launch_error(ElevatedLaunchError::Unsupported),
            AppError::LaunchUnavailable
        );
        assert_eq!(
            elevated_launch_error(ElevatedLaunchError::Cancelled),
            AppError::LaunchCancelled
        );
        assert_eq!(
            elevated_launch_error(ElevatedLaunchError::Failed("x".into())).code(),
            "OPERATION_FAILED"
        );
    }

    #[test]
    fn rejects_a_stale_identity_even_when_the_catalog_id_is_reused() {
        let state = AppState::default();
        let mut app = cached_app("Portable", r"F:\Tools\tool.exe");
        app.id = "portable".into();
        app.preference_identity = Some("identity:same".into());
        app.volume_id = Some("87654321".into());
        remember_catalog(&state, &[app]);

        assert!(matches!(
            resolve_launch_target(&state, "portable", Some("12345678|identity:same")),
            Err(AppError::LaunchUnavailable)
        ));
        assert!(resolve_launch_target(&state, "portable", Some("87654321|identity:same")).is_ok());
        assert!(matches!(
            resolve_launch_target(&state, "portable", None),
            Err(AppError::LaunchUnavailable)
        ));
        assert!(matches!(
            resolve_launch_target(&state, "portable", Some("|identity:same")),
            Err(AppError::LaunchUnavailable)
        ));
    }

    #[test]
    fn supplied_identity_is_checked_even_for_an_untracked_target() {
        let state = AppState::default();
        let mut app = cached_app("Editor", r"C:\Tools\tool.exe");
        app.id = "editor".into();
        app.canonical_identity = Some("target:c".into());
        remember_catalog(&state, &[app]);

        assert!(resolve_launch_target(&state, "editor", None).is_ok());
        assert!(resolve_launch_target(&state, "editor", Some("|target:c")).is_ok());
        assert!(matches!(
            resolve_launch_target(&state, "editor", Some("12345678|target:c")),
            Err(AppError::LaunchUnavailable)
        ));
        assert!(matches!(
            resolve_launch_target(&state, "editor", Some("|editor")),
            Err(AppError::LaunchUnavailable)
        ));
    }

    #[test]
    fn rejects_an_unknown_id() {
        let state = AppState::default();

        assert!(matches!(
            resolve_launch_target(&state, "missing", None),
            Err(AppError::LaunchUnavailable)
        ));
    }
}
#[cfg(test)]
#[test]
fn tracked_target_requires_matching_unique_mounted_volume_identity() {
    use crate::platform::windows::volumes::{MountedVolume, VolumeIdentity};
    let mounted = |letter, serial| MountedVolume {
        letter,
        identity: VolumeIdentity {
            serial,
            label: String::new(),
            filesystem: String::new(),
        },
    };
    let path = r"F:\Tools\editor.exe";
    assert!(validate_target_volume_with(path, None, &[]).is_ok());
    assert!(validate_target_volume_with(path, Some("12345678"), &[]).is_err());
    assert!(
        validate_target_volume_with(path, Some("12345678"), &[mounted('F', 0x87654321)]).is_err()
    );
    assert!(
        validate_target_volume_with(path, Some("12345678"), &[mounted('F', 0x12345678)]).is_ok()
    );
    assert!(validate_target_volume_with(
        path,
        Some("12345678"),
        &[mounted('F', 0x12345678), mounted('G', 0x12345678)]
    )
    .is_err());
    assert!(
        validate_target_volume_with(path, Some("12345678"), &[mounted('G', 0x12345678)]).is_err()
    );
}
