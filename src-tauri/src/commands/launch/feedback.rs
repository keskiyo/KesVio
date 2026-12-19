use super::{launcher, AppState};
use serde::Serialize;
use tauri::{Emitter, Manager};

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct LaunchStatusPayload {
    id: String,
    request_id: Option<u32>,
    state: &'static str,
}

fn status(id: String, request_id: Option<u32>, idle: bool) -> LaunchStatusPayload {
    LaunchStatusPayload {
        id,
        request_id,
        state: if idle { "ready" } else { "submitted" },
    }
}

#[cfg(test)]
pub(crate) fn status_sample() -> LaunchStatusPayload {
    status("editor".into(), Some(1), true)
}

pub(super) fn watch(
    app: tauri::AppHandle,
    id: String,
    request_id: Option<u32>,
    handle: Option<launcher::OwnedProcessHandle>,
) {
    let wait = handle.zip(app.state::<AppState>().launch_waits.acquire());
    let emit = move |idle| {
        let _ = app.emit("launch://status", status(id, request_id, idle));
    };
    if let Some((handle, permit)) = wait {
        tauri::async_runtime::spawn_blocking(move || {
            let _permit = permit;
            emit(launcher::wait_for_input_idle(&handle, 2000));
        });
    } else {
        emit(false);
    }
}

#[test]
fn no_idle_signal_does_not_claim_readiness() {
    let payload = status("editor".into(), Some(17), false);
    assert_eq!(
        serde_json::to_value(payload).unwrap(),
        serde_json::json!({"id":"editor","requestId":17,"state":"submitted"})
    );
    assert_eq!(status_sample().state, "ready");
}
