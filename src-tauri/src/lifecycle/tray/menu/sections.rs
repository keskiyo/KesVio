use super::super::model::{TrayModel, TrayPinEntry, TrayPinKind, TrayScenario};
use super::labels::{favorite_labels, menu_label, pin_label};
use super::{
    ALL_SCENARIOS_ID, FAVORITES_LABEL, FAVORITE_PREFIX, PIN_APP_PREFIX, PIN_SCENARIO_PREFIX,
    SCENARIOS_LABEL, SCENARIO_PREFIX, SHOW_ALL_FAVORITES_LABEL, SHOW_FAVORITES_ID,
};
use tauri::menu::{IsMenuItem, MenuItem, Submenu};
use tauri::AppHandle;

pub(super) fn favorites_submenu(
    app: &AppHandle,
    model: &TrayModel,
) -> tauri::Result<Submenu<tauri::Wry>> {
    let labels = favorite_labels(&model.favorites);
    let mut entries = model
        .favorites
        .iter()
        .zip(labels)
        .map(|(favorite, label)| {
            MenuItem::with_id(
                app,
                format!("{FAVORITE_PREFIX}{}", favorite.id),
                label,
                true,
                None::<&str>,
            )
        })
        .collect::<tauri::Result<Vec<_>>>()?;
    if model.more_favorites {
        entries.push(MenuItem::with_id(
            app,
            SHOW_FAVORITES_ID,
            SHOW_ALL_FAVORITES_LABEL,
            true,
            None::<&str>,
        )?);
    }
    let references = entries
        .iter()
        .map(|entry| entry as &dyn IsMenuItem<tauri::Wry>)
        .collect::<Vec<_>>();
    Submenu::with_items(app, FAVORITES_LABEL, true, &references)
}

pub(super) fn pinned_rows(
    app: &AppHandle,
    pins: &[TrayPinEntry],
) -> tauri::Result<Vec<Box<dyn IsMenuItem<tauri::Wry>>>> {
    pins.iter()
        .enumerate()
        .map(|(index, pin)| {
            let prefix = match pin.kind {
                TrayPinKind::App => PIN_APP_PREFIX,
                TrayPinKind::Scenario => PIN_SCENARIO_PREFIX,
            };
            let id = if let Some(id) = &pin.id {
                format!("{prefix}{id}")
            } else {
                format!("unavailable-pin-{index}")
            };
            let available = pin.id.is_some();
            MenuItem::with_id(
                app,
                id,
                pin_label(&pin.label, available),
                available,
                None::<&str>,
            )
            .map(|item| Box::new(item) as Box<dyn IsMenuItem<tauri::Wry>>)
        })
        .collect()
}

pub(super) fn scenarios_submenu(
    app: &AppHandle,
    scenarios: &[TrayScenario],
) -> tauri::Result<Submenu<tauri::Wry>> {
    let marked = scenarios.iter().any(|scenario| scenario.favorite);
    let mut entries = scenarios
        .iter()
        .map(|scenario| {
            MenuItem::with_id(
                app,
                format!("{SCENARIO_PREFIX}{}", scenario.id),
                menu_label(scenario, marked),
                true,
                None::<&str>,
            )
        })
        .collect::<tauri::Result<Vec<_>>>()?;
    entries.push(MenuItem::with_id(
        app,
        ALL_SCENARIOS_ID,
        "All scenarios…",
        true,
        None::<&str>,
    )?);
    let references = entries
        .iter()
        .map(|entry| entry as &dyn IsMenuItem<tauri::Wry>)
        .collect::<Vec<_>>();
    Submenu::with_items(app, SCENARIOS_LABEL, true, &references)
}
