use super::model::{usable_app_identity, TrayModel, MAX_SCENARIO_ID_CHARS, MAX_TRAY_WITNESS_CHARS};
use super::TrayView;
use tauri::menu::{IsMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::AppHandle;

mod labels;
mod sections;
pub(super) use labels::sanitize_label;
use sections::{favorites_submenu, pinned_rows, scenarios_submenu};

const SCENARIO_PREFIX: &str = "scenario:";
const FAVORITE_PREFIX: &str = "favorite:";
const PIN_APP_PREFIX: &str = "pin-app:";
const PIN_SCENARIO_PREFIX: &str = "pin-scenario:";
pub(super) const SEARCH_ID: &str = "search";
const QUICK_LAUNCH_ID: &str = "quick-launch";
const ALL_SCENARIOS_ID: &str = "all-scenarios";
const CATALOG_HEALTH_ID: &str = "catalog-health";
const MANAGE_PINS_ID: &str = "manage-pins";
pub(super) const SHOW_FAVORITES_ID: &str = "show-favorites";
pub(super) const OPEN_LABEL: &str = "Open KesVio";
pub(super) const SEARCH_LABEL: &str = "Search";
pub(super) const FAVORITES_LABEL: &str = "Favorite apps";
pub(super) const SHOW_ALL_FAVORITES_LABEL: &str = "Show all favorites…";
pub(super) const SCENARIOS_LABEL: &str = "Scenarios";
pub(super) const QUIT_LABEL: &str = "Quit";

#[derive(Debug, Eq, PartialEq)]
pub(super) enum TrayAction {
    Open,
    Quit,
    Search,
    View(TrayView),
    ForceFullScan,
    ShowFavorites,
    RunScenario(String),
    LaunchApp(String, String),
}

pub(super) fn tray_action(id: &str) -> Option<TrayAction> {
    match id {
        "open" => Some(TrayAction::Open),
        "quit" => Some(TrayAction::Quit),
        SEARCH_ID => Some(TrayAction::Search),
        QUICK_LAUNCH_ID => Some(TrayAction::View(TrayView::QuickLaunch)),
        ALL_SCENARIOS_ID => Some(TrayAction::View(TrayView::Scenarios)),
        CATALOG_HEALTH_ID => Some(TrayAction::View(TrayView::CatalogHealth)),
        MANAGE_PINS_ID => Some(TrayAction::View(TrayView::ManagePins)),
        SHOW_FAVORITES_ID => Some(TrayAction::ShowFavorites),
        super::scan::FORCE_SCAN_ID => Some(TrayAction::ForceFullScan),
        _ => {
            if let Some(scenario) = id
                .strip_prefix(SCENARIO_PREFIX)
                .or_else(|| id.strip_prefix(PIN_SCENARIO_PREFIX))
            {
                return usable_id(scenario).map(|id| TrayAction::RunScenario(id.to_owned()));
            }
            let app = id
                .strip_prefix(FAVORITE_PREFIX)
                .or_else(|| id.strip_prefix(PIN_APP_PREFIX))?;
            if app.len() > (MAX_SCENARIO_ID_CHARS + MAX_TRAY_WITNESS_CHARS) * 6 + 16 {
                return None;
            }
            let (id, expected_identity): (String, String) = serde_json::from_str(app).ok()?;
            (usable_id(&id).is_some() && usable_app_identity(&expected_identity))
                .then_some(TrayAction::LaunchApp(id, expected_identity))
        }
    }
}

fn usable_id(id: &str) -> Option<&str> {
    (!id.trim().is_empty() && id.chars().count() <= MAX_SCENARIO_ID_CHARS).then_some(id)
}

fn app_menu_id(prefix: &str, id: &str, expected_identity: &str) -> Option<String> {
    usable_id(id)?;
    if !usable_app_identity(expected_identity) {
        return None;
    }
    let encoded = serde_json::to_string(&(id, expected_identity)).ok()?;
    Some(format!("{prefix}{encoded}"))
}

pub(super) fn build_menu(
    app: &AppHandle,
    model: &TrayModel,
    scan: &MenuItem<tauri::Wry>,
) -> tauri::Result<Menu<tauri::Wry>> {
    let mut owned: Vec<Box<dyn IsMenuItem<tauri::Wry>>> = Vec::new();
    owned.push(Box::new(MenuItem::with_id(
        app,
        "open",
        OPEN_LABEL,
        true,
        None::<&str>,
    )?));
    owned.push(Box::new(MenuItem::with_id(
        app,
        QUICK_LAUNCH_ID,
        "Quick launch…",
        true,
        None::<&str>,
    )?));
    owned.push(Box::new(MenuItem::with_id(
        app,
        SEARCH_ID,
        SEARCH_LABEL,
        true,
        None::<&str>,
    )?));
    if !model.pins.is_empty() {
        owned.push(Box::new(PredefinedMenuItem::separator(app)?));
        owned.extend(pinned_rows(app, &model.pins)?);
        owned.push(Box::new(PredefinedMenuItem::separator(app)?));
    }
    if !model.favorites.is_empty() {
        owned.push(Box::new(favorites_submenu(app, model)?));
    }
    owned.push(Box::new(scenarios_submenu(app, &model.scenarios)?));
    owned.push(Box::new(PredefinedMenuItem::separator(app)?));
    let catalog_health = MenuItem::with_id(
        app,
        CATALOG_HEALTH_ID,
        "Catalog Health…",
        true,
        None::<&str>,
    )?;
    owned.push(Box::new(Submenu::with_items(
        app,
        "Catalog",
        true,
        &[&catalog_health, scan],
    )?));
    owned.push(Box::new(MenuItem::with_id(
        app,
        MANAGE_PINS_ID,
        "Manage tray pins…",
        true,
        None::<&str>,
    )?));
    owned.push(Box::new(PredefinedMenuItem::separator(app)?));
    owned.push(Box::new(MenuItem::with_id(
        app,
        "quit",
        QUIT_LABEL,
        true,
        None::<&str>,
    )?));
    let references = owned.iter().map(|item| item.as_ref()).collect::<Vec<_>>();
    Menu::with_items(app, &references)
}

#[cfg(test)]
mod tests;
