use super::{is_valid_catalog_id, CloseRequest, MAX_CLOSE_BATCH};
use crate::app_state::{AppState, CloseTarget};
use crate::catalog::LaunchKind;
use crate::error::AppError;
use crate::platform::windows::closer;
use std::collections::HashMap;
use std::path::{Path, PathBuf};

pub(super) fn native_target(target: &CloseTarget) -> closer::CloseTarget {
    closer::CloseTarget::new(
        PathBuf::from(&target.path),
        target.install_root.as_ref().map(PathBuf::from),
    )
}

fn block_remaining(request: &mut CloseRequest) {
    request.blocked += request.targets.len();
    request.targets.clear();
}

pub(super) fn protect_launched_targets(
    state: &AppState,
    request: &mut CloseRequest,
    protected: Option<&HashMap<String, String>>,
) -> Result<(), AppError> {
    let Some(protected) = protected.filter(|entries| !entries.is_empty()) else {
        return Ok(());
    };
    if protected.len() > MAX_CLOSE_BATCH {
        block_remaining(request);
        return Ok(());
    }
    let launched = state
        .launch_targets
        .lock()
        .map_err(|_| AppError::CloseDataUnavailable)?;
    let closable = state
        .close_targets
        .lock()
        .map_err(|_| AppError::CloseDataUnavailable)?;
    let mut images = Vec::with_capacity(protected.len());
    for (id, witness) in protected {
        let Some(launched_target) = launched
            .get(id)
            .filter(|target| is_valid_catalog_id(id) && target.identity_witness == *witness)
        else {
            block_remaining(request);
            return Ok(());
        };
        if let Some(target) = closable.get(id) {
            if target.identity_witness != *witness {
                block_remaining(request);
                return Ok(());
            }
            images.push(native_target(target));
        } else if launched_target.kind == LaunchKind::Shortcut
            || (launched_target.kind == LaunchKind::Executable
                && Path::new(&launched_target.path)
                    .extension()
                    .is_some_and(|ext| ext.eq_ignore_ascii_case("exe")))
        {
            block_remaining(request);
            return Ok(());
        }
    }
    drop(closable);
    drop(launched);
    let before = request.targets.len();
    request.targets.retain(|target| {
        let target = native_target(target);
        !images
            .iter()
            .any(|image| closer::targets_overlap(image, &target))
    });
    request.blocked += before - request.targets.len();
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    use crate::app_state::{cached_app, remember_catalog};
    use crate::catalog::LaunchKind;

    fn state() -> AppState {
        let state = AppState::default();
        let mut launch = cached_app("Editor", r"C:\Tools\editor.exe");
        launch.id = "launch".into();
        launch.preference_identity = Some("launch-identity".into());
        let mut close = cached_app("Editor mode", r"C:\Menu\editor-mode.lnk");
        close.id = "close".into();
        close.preference_identity = Some("close-identity".into());
        close.launch_kind = LaunchKind::Shortcut;
        close.resolved_path = Some(r"c:\TOOLS\EDITOR.EXE".into());
        let mut unrelated = cached_app("Other", r"C:\Other\other.exe");
        unrelated.id = "other".into();
        let mut uri = cached_app("Game", "steam://rungameid/123");
        uri.id = "uri".into();
        remember_catalog(&state, &[launch, close, unrelated, uri]);
        state
    }

    fn request(state: &AppState) -> CloseRequest {
        super::super::resolve_close_targets(state, vec!["close".into(), "other".into()], None)
            .unwrap()
    }

    #[test]
    fn blocks_a_distinct_shortcut_whose_resolved_image_was_just_launched() {
        let state = state();
        let mut request = request(&state);
        let protected = HashMap::from([("launch".into(), "|launch-identity".into())]);
        protect_launched_targets(&state, &mut request, Some(&protected)).unwrap();
        assert_eq!(request.blocked, 1);
        assert_eq!(request.targets.len(), 1);
        assert_eq!(request.targets[0].path, r"C:\Other\other.exe");
    }

    #[test]
    fn refuses_the_batch_after_a_protected_identity_changes_or_is_missing() {
        let state = state();
        for (id, witness) in [("launch", "|stale"), ("gone", "|gone")] {
            let mut request = request(&state);
            let protected = HashMap::from([(id.into(), witness.into())]);
            protect_launched_targets(&state, &mut request, Some(&protected)).unwrap();
            assert_eq!(request.blocked, 2);
            assert!(request.targets.is_empty());
        }
    }

    #[test]
    fn refuses_close_when_a_direct_launch_image_is_not_in_the_close_catalog() {
        let state = state();
        let mut request = request(&state);
        state.close_targets.lock().unwrap().remove("launch");
        let protected = HashMap::from([("launch".into(), "|launch-identity".into())]);
        protect_launched_targets(&state, &mut request, Some(&protected)).unwrap();
        assert_eq!(request.blocked, 2);
        assert!(request.targets.is_empty());
    }
    #[test]
    fn rejects_overbound_protection_before_resolving_targets() {
        let state = state();
        let mut request = request(&state);
        let protected = (0..=super::super::MAX_CLOSE_BATCH)
            .map(|index| (format!("id:{index}"), format!("|id:{index}")))
            .collect();
        protect_launched_targets(&state, &mut request, Some(&protected)).unwrap();
        assert_eq!(request.blocked, 2);
        assert!(request.targets.is_empty());
    }

    #[test]
    fn keeps_standalone_close_and_known_nonimage_launches_unchanged() {
        let state = state();
        let before = request(&state);
        let mut unchanged = request(&state);
        protect_launched_targets(&state, &mut unchanged, None).unwrap();
        assert_eq!(unchanged, before);
        let uri = HashMap::from([("uri".into(), "|uri".into())]);
        protect_launched_targets(&state, &mut unchanged, Some(&uri)).unwrap();
        assert_eq!(unchanged, before);
    }
}
