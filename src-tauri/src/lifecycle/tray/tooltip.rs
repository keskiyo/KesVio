use super::{sanitize_label, TOOLTIP, TRAY_ID};
use crate::error::AppError;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

#[derive(Default)]
pub(super) struct TrayTooltip(Mutex<TooltipParts>);

#[derive(Default)]
pub(super) struct TooltipParts {
    pub(super) running: Option<String>,
    pub(super) shortcut: Option<String>,
}

fn text(parts: &TooltipParts) -> String {
    match (&parts.running, &parts.shortcut) {
        (Some(name), _) => format!("{TOOLTIP} — running {}", sanitize_label(name)),
        (None, Some(keys)) => format!("{TOOLTIP} — {}", sanitize_label(keys)),
        (None, None) => TOOLTIP.to_owned(),
    }
}

fn update_parts(app: &AppHandle, change: impl FnOnce(&mut TooltipParts)) -> Result<(), String> {
    let state = app
        .try_state::<TrayTooltip>()
        .ok_or_else(|| "Tray tooltip state is unavailable".to_owned())?;
    let mut parts = state
        .0
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    change(&mut parts);
    Ok(())
}

fn set_on_main(app: &AppHandle) -> Result<(), String> {
    let tray = app
        .tray_by_id(TRAY_ID)
        .ok_or_else(|| "Tray icon is unavailable".to_owned())?;
    let state = app
        .try_state::<TrayTooltip>()
        .ok_or_else(|| "Tray tooltip state is unavailable".to_owned())?;
    let tooltip = {
        let parts = state
            .0
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        text(&parts)
    };
    tray.set_tooltip(Some(&tooltip))
        .map_err(|error| error.to_string())
}

pub(super) fn apply(app: &AppHandle, change: impl FnOnce(&mut TooltipParts)) {
    if let Err(error) = update_parts(app, change) {
        log::error!("Could not update the tray tooltip: {error}");
        return;
    }
    let handle = app.clone();
    if let Err(error) = app.run_on_main_thread(move || {
        if let Err(error) = set_on_main(&handle) {
            log::error!("Could not update the tray tooltip: {error}");
        }
    }) {
        log::error!("Could not reach the main thread for the tray tooltip: {error}");
    }
}

pub(super) async fn apply_confirmed(
    app: &AppHandle,
    change: impl FnOnce(&mut TooltipParts),
) -> Result<(), AppError> {
    update_parts(app, change).map_err(AppError::Other)?;
    let (sender, mut receiver) = tauri::async_runtime::channel(1);
    let handle = app.clone();
    app.run_on_main_thread(move || {
        let result = set_on_main(&handle);
        if let Err(error) = &result {
            log::error!("Could not update the tray tooltip: {error}");
        }
        let _ = sender.try_send(result);
    })
    .map_err(|error| error.to_string())?;
    receiver
        .recv()
        .await
        .ok_or_else(|| AppError::Other("Tray tooltip update interrupted".into()))?
        .map_err(AppError::Other)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parts(running: Option<&str>, shortcut: Option<&str>) -> TooltipParts {
        TooltipParts {
            running: running.map(str::to_owned),
            shortcut: shortcut.map(str::to_owned),
        }
    }

    #[test]
    fn names_the_shortcut_that_opens_kesvio_while_idle() {
        assert_eq!(
            text(&parts(None, Some("Win+Shift+Q"))),
            "KesVio — Win+Shift+Q"
        );
    }

    #[test]
    fn stays_plain_when_no_shortcut_is_registered() {
        assert_eq!(text(&parts(None, None)), "KesVio");
    }

    #[test]
    fn a_running_scenario_takes_precedence_over_the_shortcut() {
        assert_eq!(
            text(&parts(Some("Gaming"), Some("Win+Shift+Q"))),
            "KesVio — running Gaming"
        );
    }

    #[test]
    fn stopping_a_scenario_shows_the_shortcut_changed_while_it_ran() {
        let mut current = parts(Some("Gaming"), Some("Win+Shift+Q"));
        current.shortcut = Some("Win+Shift+J".to_owned());
        assert_eq!(text(&current), "KesVio — running Gaming");
        current.running = None;
        assert_eq!(text(&current), "KesVio — Win+Shift+J");
    }
}
