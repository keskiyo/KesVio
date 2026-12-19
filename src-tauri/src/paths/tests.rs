use super::*;

fn resolved() -> Locations {
    Locations {
        root: Some(PathBuf::from(r"C:\Apps\KesVio\KesVioData")),
    }
}

#[test]
fn a_resolved_root_carries_separate_data_and_log_folders() {
    let locations = resolved();

    assert_eq!(
        locations.data(),
        Some(PathBuf::from(r"C:\Apps\KesVio\KesVioData\data"))
    );
    assert_eq!(
        locations.logs(),
        Some(PathBuf::from(r"C:\Apps\KesVio\KesVioData\logs"))
    );
}

#[test]
fn without_a_root_every_folder_falls_back_to_the_platform_location() {
    let locations = Locations::default();

    assert_eq!(locations.data(), None);
    assert_eq!(locations.logs(), None);
}

#[test]
fn a_resolved_root_answers_both_directory_requests() {
    let locations = resolved();

    assert_eq!(
        managed_directory(Some(&locations), Locations::data),
        Some(PathBuf::from(r"C:\Apps\KesVio\KesVioData\data"))
    );
    assert_eq!(
        managed_directory(Some(&locations), Locations::logs),
        Some(PathBuf::from(r"C:\Apps\KesVio\KesVioData\logs"))
    );
}

#[test]
fn the_report_fallback_avoids_the_directory_the_per_user_installer_occupies() {
    let Some(local) = std::env::var_os("LOCALAPPDATA") else {
        return;
    };
    let base = PathBuf::from(local);
    let Some(directory) = report_dir() else {
        return;
    };
    if !directory.starts_with(&base) {
        return;
    }

    assert_ne!(directory, base.join("KesVio"));
    assert_eq!(
        directory,
        base.join(if cfg!(debug_assertions) {
            "keskiyo.kesvio.dev"
        } else {
            BUNDLE_IDENTIFIER
        })
    );
}

#[test]
fn an_unmanaged_or_empty_state_has_no_directory() {
    let unresolved = Locations::default();

    assert_eq!(managed_directory(None, Locations::data), None);
    assert_eq!(managed_directory(None, Locations::logs), None);
    assert_eq!(managed_directory(Some(&unresolved), Locations::data), None);
    assert_eq!(managed_directory(Some(&unresolved), Locations::logs), None);
}
