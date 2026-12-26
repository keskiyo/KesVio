mod menu;
mod menu_sync;
mod model;
mod scan;
mod search;
mod tooltip;
mod view;

#[cfg(test)]
pub(crate) use scan::FORCE_SCAN_EVENT;
pub(crate) use search::take_intent as take_search_intent;
#[cfg(test)]
pub(crate) use search::SEARCH_EVENT;
#[cfg(test)]
pub(crate) use view::VIEW_EVENT;
pub(crate) use view::{take_intent as take_view_intent, TrayView};

pub(crate) use model::{
    usable_app_identity, TrayFavorite, TrayPinEntry, TrayPinKind, TrayScenario,
    MAX_SCENARIO_ID_CHARS, MAX_TRAY_FAVORITES, MAX_TRAY_PINS, MAX_TRAY_SCENARIOS,
};

use crate::error::AppError;
use menu::{build_menu, sanitize_label, tray_action, TrayAction};
use model::{TrayModel, TrayModelState};
use serde::Serialize;
use std::sync::Arc;
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager};

use super::{show_main_window, window_state, LifecycleState};

const TRAY_ID: &str = "kesvio";
const RUN_SCENARIO_EVENT: &str = "tray://run-scenario";
pub(crate) const LAUNCH_APP_EVENT: &str = "tray://launch-app";
pub(crate) const SHOW_FAVORITES_EVENT: &str = "tray://show-favorites";
const TOOLTIP: &str = "KesVio";

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct TrayScenarioRun {
    id: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct TrayAppLaunch {
    id: String,
    expected_identity: String,
}

pub(crate) async fn apply_scenarios(
    app: &AppHandle,
    scenarios: Vec<TrayScenario>,
) -> Result<(), AppError> {
    menu_sync::update(app, move |model| model.scenarios = scenarios).await
}

pub(crate) async fn apply_favorites(
    app: &AppHandle,
    favorites: Vec<TrayFavorite>,
    more: bool,
) -> Result<(), AppError> {
    menu_sync::update(app, move |model| {
        model.favorites = favorites;
        model.more_favorites = more;
    })
    .await
}

pub(crate) async fn apply_pins(app: &AppHandle, pins: Vec<TrayPinEntry>) -> Result<(), AppError> {
    menu_sync::update(app, move |model| model.pins = pins).await
}

pub(crate) fn apply_scan_state(app: &AppHandle, busy: bool) {
    scan::apply_state(app, busy);
}

pub(crate) async fn apply_running(app: &AppHandle, label: Option<String>) -> Result<(), AppError> {
    tooltip::apply_confirmed(app, |parts| parts.running = label).await
}

pub(crate) fn apply_shortcut(app: &AppHandle, label: Option<String>) {
    tooltip::apply(app, |parts| parts.shortcut = label);
}

fn show_and_emit(app: &AppHandle, event: &str) {
    show_main_window(app);
    if let Err(error) = app.emit(event, ()) {
        log::error!("Could not dispatch {event}: {error}");
    }
}

pub(crate) fn setup_tray(app: &AppHandle, state: Arc<LifecycleState>) -> tauri::Result<()> {
    app.manage(TrayModelState::default());
    app.manage(search::TraySearchIntent::default());
    app.manage(view::TrayViewIntent::default());
    app.manage(tooltip::TrayTooltip::default());
    let scan_item = scan::create_item(app)?;
    let menu = build_menu(app, &TrayModel::default(), &scan_item)?;
    let icon = app.default_window_icon().cloned();
    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        .show_menu_on_left_click(false)
        .tooltip(TOOLTIP)
        .on_menu_event(move |app, event| match tray_action(event.id().as_ref()) {
            Some(TrayAction::Open) => show_main_window(app),
            Some(TrayAction::Search) => search::request(app),
            Some(TrayAction::View(target)) => view::request(app, target),
            Some(TrayAction::ForceFullScan) => scan::request(app),
            Some(TrayAction::ShowFavorites) => show_and_emit(app, SHOW_FAVORITES_EVENT),
            Some(TrayAction::Quit) => {
                window_state::persist(app, &state);
                state.mark_quitting();
                app.exit(0);
            }
            Some(TrayAction::RunScenario(id)) => {
                let _ = app.emit(RUN_SCENARIO_EVENT, TrayScenarioRun { id });
            }
            Some(TrayAction::LaunchApp(id, expected_identity)) => {
                let _ = app.emit(
                    LAUNCH_APP_EVENT,
                    TrayAppLaunch {
                        id,
                        expected_identity,
                    },
                );
            }
            None => {}
        })
        .on_tray_icon_event(|tray, event| {
            if matches!(
                event,
                TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                }
            ) {
                show_main_window(tray.app_handle());
            }
        });
    if let Some(icon) = icon {
        builder = builder.icon(icon);
    }
    builder.build(app)?;
    scan::remember_item(app, scan_item);
    log::info!("Tray icon created: id={TRAY_ID}");
    Ok(())
}

#[cfg(test)]
pub(crate) fn run_scenario_sample() -> serde_json::Value {
    serde_json::to_value(TrayScenarioRun {
        id: "custom:1".into(),
    })
    .expect("the tray payload serializes")
}

#[cfg(test)]
pub(crate) fn launch_app_sample() -> serde_json::Value {
    serde_json::to_value(TrayAppLaunch {
        id: "path:c:\\tools\\editor.exe".into(),
        expected_identity: "|path:c:\\tools\\editor.exe".into(),
    })
    .expect("the tray payload serializes")
}
