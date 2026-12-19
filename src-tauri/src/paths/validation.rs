use crate::catalog::{cache, scan_settings::ScanSettings};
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
    let scan = stage.join("scan-settings.json");
    if scan.try_exists()? {
        serde_json::from_slice::<ScanSettings>(&fs::read(scan)?)?;
    }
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
