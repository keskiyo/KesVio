use crate::error::AppError;
use crate::lifecycle::{
    usable_app_identity, TrayFavorite, TrayPinEntry, TrayPinKind, TrayScenario,
    MAX_SCENARIO_ID_CHARS, MAX_TRAY_FAVORITES, MAX_TRAY_PINS, MAX_TRAY_SCENARIOS,
};
use tauri::AppHandle;

const MAX_RUNNING_LABEL_CHARS: usize = 120;

fn usable_id(id: &str) -> bool {
    let id = id.trim();
    !id.is_empty() && id.chars().count() <= MAX_SCENARIO_ID_CHARS
}

fn accepted(entries: Vec<TrayScenario>) -> Vec<TrayScenario> {
    entries
        .into_iter()
        .filter(|entry| usable_id(&entry.id))
        .take(MAX_TRAY_SCENARIOS)
        .collect()
}

fn accepted_apps(entries: Vec<TrayFavorite>, limit: usize) -> Vec<TrayFavorite> {
    entries
        .into_iter()
        .filter(|entry| {
            usable_id(&entry.id)
                && crate::commands::is_valid_catalog_id(&entry.id)
                && usable_app_identity(&entry.expected_identity)
        })
        .take(limit)
        .collect()
}

fn accepted_favorites(entries: Vec<TrayFavorite>) -> Vec<TrayFavorite> {
    accepted_apps(entries, MAX_TRAY_FAVORITES)
}

fn accepted_label(label: Option<String>) -> Option<String> {
    label
        .map(|value| {
            value
                .chars()
                .take(MAX_RUNNING_LABEL_CHARS)
                .collect::<String>()
        })
        .filter(|value| !value.trim().is_empty())
}

#[tauri::command]
pub(crate) async fn set_tray_scenarios(
    app: AppHandle,
    entries: Vec<TrayScenario>,
) -> Result<(), AppError> {
    crate::lifecycle::set_tray_scenarios(&app, accepted(entries)).await
}

#[tauri::command]
pub(crate) async fn set_tray_favorites(
    app: AppHandle,
    entries: Vec<TrayFavorite>,
    more: bool,
) -> Result<(), AppError> {
    crate::lifecycle::set_tray_favorites(&app, accepted_favorites(entries), more).await
}

#[tauri::command]
pub(crate) async fn set_tray_running(
    app: AppHandle,
    label: Option<String>,
) -> Result<(), AppError> {
    crate::lifecycle::set_tray_running(&app, accepted_label(label)).await
}

#[tauri::command]
pub(crate) async fn set_tray_pins(
    app: AppHandle,
    entries: Vec<TrayPinEntry>,
) -> Result<(), AppError> {
    crate::lifecycle::set_tray_pins(&app, accepted_pins(entries)).await
}

fn accepted_pins(entries: Vec<TrayPinEntry>) -> Vec<TrayPinEntry> {
    let mut ids = std::collections::HashSet::new();
    entries
        .into_iter()
        .take(MAX_TRAY_PINS)
        .filter_map(|mut entry| {
            entry.id = entry.id.filter(|id| {
                usable_id(id)
                    && (entry.kind != TrayPinKind::App
                        || (crate::commands::is_valid_catalog_id(id)
                            && entry
                                .expected_identity
                                .as_deref()
                                .is_some_and(usable_app_identity)))
            });
            if entry.id.is_none() || entry.kind != TrayPinKind::App {
                entry.expected_identity = None;
            }
            if let Some(id) = &entry.id {
                if !ids.insert((entry.kind, id.clone())) {
                    return None;
                }
            }
            Some(entry)
        })
        .collect()
}

#[tauri::command]
pub(crate) async fn set_tray_scan_state(app: AppHandle, busy: bool) -> Result<(), AppError> {
    crate::lifecycle::set_tray_scan_state(&app, busy);
    Ok(())
}

#[tauri::command]
pub(crate) fn take_tray_search_intent(app: AppHandle) -> bool {
    crate::lifecycle::take_tray_search_intent(&app)
}

#[tauri::command]
pub(crate) fn take_tray_view_intent(app: AppHandle) -> Option<crate::lifecycle::TrayView> {
    crate::lifecycle::take_tray_view_intent(&app)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(id: &str) -> TrayScenario {
        TrayScenario {
            id: id.into(),
            label: id.into(),
            favorite: false,
        }
    }

    fn favorite(id: &str) -> TrayFavorite {
        TrayFavorite {
            id: id.into(),
            label: id.into(),
            expected_identity: format!("|{id}"),
        }
    }

    #[test]
    fn pins_preserve_unavailable_slots_and_never_admit_more_than_three() {
        let pin = |kind, id: &str| TrayPinEntry {
            kind,
            id: Some(id.into()),
            label: id.into(),
            expected_identity: Some(format!("|{id}")),
        };
        let entries = accepted_pins(vec![
            pin(TrayPinKind::App, "path:c:\\tools\\editor.exe"),
            pin(TrayPinKind::App, "   "),
            pin(TrayPinKind::Scenario, "custom:work"),
            pin(TrayPinKind::Scenario, "custom:play"),
        ]);
        assert_eq!(entries.len(), 3);
        assert!(entries[0].id.is_some());
        assert_eq!(entries[1].id, None);
        assert_eq!(entries[2].id.as_deref(), Some("custom:work"));
    }

    #[test]
    fn favorites_drop_malformed_identity_and_pins_disable_missing_witness() {
        let mut malformed = favorite("editor");
        malformed.expected_identity = "malformed".into();
        assert!(accepted_favorites(vec![malformed]).is_empty());
        let missing: TrayPinEntry =
            serde_json::from_str(r#"{"kind":"app","id":"editor","label":"Editor"}"#).unwrap();
        let accepted = accepted_pins(vec![missing]);
        assert_eq!(accepted[0].id, None);
        assert_eq!(accepted[0].expected_identity, None);
    }

    #[test]
    fn the_tray_never_receives_more_entries_than_it_shows() {
        let entries = (0..MAX_TRAY_SCENARIOS + 3)
            .map(|index| entry(&format!("custom:{index}")))
            .collect();

        assert_eq!(accepted(entries).len(), MAX_TRAY_SCENARIOS);
    }

    #[test]
    fn an_entry_without_a_usable_id_never_reaches_the_menu() {
        let entries = vec![
            entry(""),
            entry("   "),
            entry(&"a".repeat(MAX_SCENARIO_ID_CHARS + 1)),
            entry("custom:1"),
        ];

        assert_eq!(accepted(entries), vec![entry("custom:1")]);
    }

    #[test]
    fn favorites_are_capped_and_drop_blank_or_oversized_ids() {
        let entries = [
            favorite(""),
            favorite(&"a".repeat(MAX_SCENARIO_ID_CHARS + 1)),
        ]
        .into_iter()
        .chain(
            (0..MAX_TRAY_FAVORITES + 2)
                .map(|index| favorite(&format!("path:c:\\tools\\app{index}.exe"))),
        )
        .collect::<Vec<_>>();

        let kept = accepted_favorites(entries);

        assert_eq!(kept.len(), MAX_TRAY_FAVORITES);
        assert!(kept.iter().all(|entry| entry.id.starts_with("path:")));
    }

    #[test]
    fn a_blank_running_label_clears_the_tooltip_instead_of_showing_nothing() {
        assert_eq!(accepted_label(Some("   ".into())), None);
        assert_eq!(accepted_label(None), None);
        assert_eq!(accepted_label(Some("Work".into())), Some("Work".into()));
    }

    #[test]
    fn a_running_label_is_bounded_before_it_reaches_the_shell() {
        let label = accepted_label(Some("a".repeat(MAX_RUNNING_LABEL_CHARS * 2)));

        assert_eq!(
            label.map(|value| value.chars().count()),
            Some(MAX_RUNNING_LABEL_CHARS)
        );
    }
}
