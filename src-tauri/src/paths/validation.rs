use crate::catalog::{cache, scan_settings};
use crate::lifecycle::window_state;
use crate::platform::windows::global_shortcut;
use std::fs;
use std::io::{self, ErrorKind};
use std::path::Path;

pub(super) fn validate(stage: &Path) -> io::Result<()> {
    if (stage.join("apps-cache.json").try_exists()?
        || stage.join("apps-cache.json.bak").try_exists()?)
        && (cache::has_newer_schema(stage) || cache::read_hydration_document(stage).is_none())
    {
        return Err(ErrorKind::InvalidData.into());
    }
    scan_settings::read_stored(stage)?;
    let window = stage.join("window-state.json");
    if window.try_exists()? && !window_state::valid_document(&fs::read(window)?) {
        return Err(ErrorKind::InvalidData.into());
    }
    if stage.join("global-shortcut.json").try_exists()?
        && global_shortcut::read_stored(stage).is_none()
    {
        return Err(ErrorKind::InvalidData.into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migration_never_publishes_invalid_settings_or_receipt() {
        let dir = tempfile::tempdir().unwrap();
        let source = dir.path().join("source");
        let destination = dir.path().join("data");
        fs::create_dir(&source).unwrap();
        let bytes = br#"{"autoScanFixedDrives":false,"volumeBindings":{"f:/tools":"11111111","F:\\Tools":"22222222"}}"#;
        fs::write(source.join("scan-settings.json"), bytes).unwrap();
        assert!(super::super::migration::migrate(
            &destination,
            Some(&source),
            b"receipt",
            validate
        )
        .is_err());
        assert!(!destination.exists());
        assert_eq!(fs::read(source.join("scan-settings.json")).unwrap(), bytes);
    }

    #[test]
    fn staged_validation_matches_runtime_scan_settings_parser() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("scan-settings.json");
        for invalid in [
            r#"{"autoScanFixedDrives":true,"volumeBindings":[]}"#,
            r#"{"autoScanFixedDrives":true,"volumeBindings":{"F:/Tools":"11111111","f:\\tools":"22222222"}}"#,
        ] {
            fs::write(&file, invalid).unwrap();
            assert!(crate::catalog::scan_settings::read_stored(dir.path()).is_err());
            assert!(validate(dir.path()).is_err());
        }
        fs::write(
            &file,
            r#"{"autoScanFixedDrives":true,"includedPaths":["F:\\Tools"],"futureField":true}"#,
        )
        .unwrap();
        assert!(validate(dir.path()).is_ok());
    }

    #[test]
    fn staged_validation_refuses_missing_settings_with_explicit_volume_history() {
        let dir = tempfile::tempdir().unwrap();
        let mut app = crate::app_state::cached_app("Editor", r"F:\Tools\editor.exe");
        app.scan_folder = Some(r"F:\Tools".into());
        cache::write_document(
            dir.path(),
            &cache::CatalogCache {
                apps: vec![app],
                ..Default::default()
            },
        )
        .unwrap();
        assert!(crate::catalog::scan_settings::read_stored(dir.path()).is_err());
        assert!(validate(dir.path()).is_err());
    }
}
