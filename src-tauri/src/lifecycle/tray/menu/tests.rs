use super::super::model::{TrayFavorite, TrayScenario};
use super::labels::{
    favorite_labels, menu_label, pin_label, FALLBACK_LABEL, FAVORITE_MARK, MAX_LABEL_CHARS,
};
use super::*;

#[test]
fn tray_menu_ids_map_to_explicit_actions() {
    assert_eq!(tray_action("open"), Some(TrayAction::Open));
    assert_eq!(tray_action("quit"), Some(TrayAction::Quit));
    assert_eq!(tray_action("unknown"), None);
    assert_eq!(
        tray_action("force-full-scan"),
        Some(TrayAction::ForceFullScan)
    );
    assert_eq!(tray_action("search"), Some(TrayAction::Search));
    assert_eq!(
        tray_action("quick-launch"),
        Some(TrayAction::View(TrayView::QuickLaunch))
    );
    assert_eq!(
        tray_action("all-scenarios"),
        Some(TrayAction::View(TrayView::Scenarios))
    );
    assert_eq!(
        tray_action("catalog-health"),
        Some(TrayAction::View(TrayView::CatalogHealth))
    );
    assert_eq!(
        tray_action("manage-pins"),
        Some(TrayAction::View(TrayView::ManagePins))
    );
    assert_eq!(
        tray_action("show-favorites"),
        Some(TrayAction::ShowFavorites)
    );
    assert_eq!(tray_action("catalog-status"), None);
    assert_eq!(tray_action("pause:30"), None);
    assert_eq!(tray_action("resume-scans"), None);
}

#[test]
fn pinned_actions_use_the_same_resolved_launch_paths() {
    assert_eq!(
        tray_action(
            &app_menu_id(PIN_APP_PREFIX, "path:c:\\editor.exe", "|portable:editor").unwrap()
        ),
        Some(TrayAction::LaunchApp(
            "path:c:\\editor.exe".into(),
            "|portable:editor".into()
        ))
    );
    assert_eq!(
        tray_action("pin-scenario:custom:work"),
        Some(TrayAction::RunScenario("custom:work".into()))
    );
    assert_eq!(tray_action("unavailable-pin-0"), None);
}

#[test]
fn a_favorite_menu_id_carries_the_catalog_id_it_launches() {
    assert_eq!(
        tray_action(
            &app_menu_id(
                FAVORITE_PREFIX,
                "path:c:\\tools\\editor.exe",
                "11111111|portable:editor"
            )
            .unwrap()
        ),
        Some(TrayAction::LaunchApp(
            "path:c:\\tools\\editor.exe".into(),
            "11111111|portable:editor".into()
        ))
    );
    assert_eq!(tray_action("favorite:"), None);
    assert_eq!(
        tray_action(&format!(
            "favorite:{}",
            "a".repeat(MAX_SCENARIO_ID_CHARS + 1)
        )),
        None
    );
}

#[test]
fn a_legacy_unwitnessed_menu_id_is_ignored() {
    assert_eq!(tray_action("favorite:path:c:\\tools\\editor.exe"), None);
    assert_eq!(tray_action("pin-app:path:c:\\tools\\editor.exe"), None);
}

#[test]
fn the_actual_menu_id_keeps_old_and_new_witnesses_separate() {
    let id = "path:F:\\Tools\\工具|\"editor.exe";
    let old = "11111111|portable:old|工具";
    let new = "22222222|portable:new|工具";
    for prefix in [FAVORITE_PREFIX, PIN_APP_PREFIX] {
        let old_item = app_menu_id(prefix, id, old).unwrap();
        let new_item = app_menu_id(prefix, id, new).unwrap();
        assert_ne!(old_item, new_item);
        assert_eq!(
            tray_action(&old_item),
            Some(TrayAction::LaunchApp(id.into(), old.into()))
        );
        assert_eq!(
            tray_action(&new_item),
            Some(TrayAction::LaunchApp(id.into(), new.into()))
        );
    }
}

#[test]
fn a_malformed_or_oversized_menu_identity_is_ignored() {
    assert_eq!(tray_action("favorite:[\"editor\",false]"), None);
    assert_eq!(tray_action("favorite:[\"editor\",\"\"]"), None);
    assert_eq!(tray_action("favorite:[\"editor\",\"no delimiter\"]"), None);
    assert_eq!(
        tray_action("favorite:[\"editor\",\"|app\",\"extra\"]"),
        None
    );
    let oversize = format!("|{}", "a".repeat(MAX_TRAY_WITNESS_CHARS));
    assert!(app_menu_id(FAVORITE_PREFIX, "editor", &oversize).is_none());
    let json = serde_json::to_string(&("editor", oversize)).unwrap();
    assert_eq!(tray_action(&format!("favorite:{json}")), None);
    assert!(app_menu_id(PIN_APP_PREFIX, " ", "|app").is_none());
}

#[test]
fn a_retired_recent_menu_id_is_ignored() {
    assert_eq!(tray_action("recent:path:c:\\tools\\editor.exe"), None);
}

fn favorite(label: &str) -> TrayFavorite {
    TrayFavorite {
        id: label.to_lowercase(),
        label: label.into(),
        expected_identity: format!("|{}", label.to_lowercase()),
    }
}

#[test]
fn identical_favorite_names_stay_distinguishable() {
    let labels = favorite_labels(&[favorite("Editor"), favorite("Editor"), favorite("Tool")]);

    assert_eq!(labels, vec!["Editor (1)", "Editor (2)", "Tool"]);
}

#[test]
fn a_scenario_menu_id_carries_the_scenario_it_runs() {
    assert_eq!(
        tray_action("scenario:custom:42"),
        Some(TrayAction::RunScenario("custom:42".into()))
    );
}

#[test]
fn a_scenario_menu_id_without_a_usable_id_is_ignored() {
    assert_eq!(tray_action("scenario:"), None);
    assert_eq!(
        tray_action(&format!(
            "scenario:{}",
            "a".repeat(MAX_SCENARIO_ID_CHARS + 1)
        )),
        None
    );
}

#[test]
fn a_label_never_reaches_the_menu_as_a_mnemonic_or_a_control_sequence() {
    assert_eq!(sanitize_label("Work & Play"), "Work && Play");
    assert_eq!(sanitize_label("Work\r\n\tPlay"), "Work Play");
    assert_eq!(sanitize_label("   "), FALLBACK_LABEL);
    assert_eq!(sanitize_label(""), FALLBACK_LABEL);
}

fn entry(label: &str, favorite: bool) -> TrayScenario {
    TrayScenario {
        id: "custom:1".into(),
        label: label.into(),
        favorite,
    }
}

#[test]
fn a_marked_menu_starts_every_name_at_one_column() {
    assert_eq!(menu_label(&entry("Gaming", true), true), "★ Gaming");
    assert_eq!(menu_label(&entry("Work", false), true), "☆ Work");
}

#[test]
fn an_unmarked_menu_shows_the_names_alone() {
    assert_eq!(menu_label(&entry("Gaming", false), false), "Gaming");
}

#[test]
fn a_starred_long_name_keeps_the_mark_and_loses_the_tail() {
    let label = menu_label(&entry(&"a".repeat(MAX_LABEL_CHARS * 2), true), true);

    assert!(label.starts_with(FAVORITE_MARK));
    assert!(label.ends_with('…'));
}

#[test]
fn a_scenario_that_omits_the_favorite_flag_is_read_as_unstarred() {
    let parsed: TrayScenario = serde_json::from_str(r#"{"id":"custom:1","label":"Gaming"}"#)
        .expect("the entry parses without the flag");

    assert!(!parsed.favorite);
    assert_eq!(menu_label(&parsed, false), "Gaming");
}

#[test]
fn the_tray_copy_is_pinned() {
    assert_eq!(OPEN_LABEL, "Open KesVio");
    assert_eq!(SEARCH_LABEL, "Search");
    assert_eq!(FAVORITES_LABEL, "Favorite apps");
    assert_eq!(SHOW_ALL_FAVORITES_LABEL, "Show all favorites…");
    assert_eq!(SCENARIOS_LABEL, "Scenarios");
    assert_eq!(QUIT_LABEL, "Quit");
    assert_eq!(super::super::scan::label(false), "Force scan");
    assert_eq!(super::super::scan::label(true), "Scanning…");
}

#[test]
fn a_long_label_is_truncated_to_a_readable_menu_width() {
    let label = sanitize_label(&"a".repeat(MAX_LABEL_CHARS * 2));

    assert_eq!(label.chars().count(), MAX_LABEL_CHARS);
    assert!(label.ends_with('…'));
}

#[test]
fn pin_labels_stay_short_even_when_the_target_is_unavailable() {
    let name = "Подключение к удаленному рабочему столу";
    let available = pin_label(name, true);
    let unavailable = pin_label(name, false);

    assert_eq!(available, "Подключение к удаленному рабо…");
    assert_eq!(unavailable, "Подключение к у… (Unavailable)");
    assert_eq!(pin_label("Work & Play", true), "Work && Play");
    assert_eq!(pin_label("Editor", false), "Editor (Unavailable)");
}
