use super::run_blocking;
use crate::error::AppError;
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri_plugin_dialog::DialogExt;

const MAX_PREFERENCES_BACKUP_BYTES: usize = 8_388_608;

fn validate_preferences_backup_contents(contents: &str) -> Result<(), AppError> {
    if contents.is_empty()
        || contents.len() > MAX_PREFERENCES_BACKUP_BYTES
        || !serde_json::from_str::<serde_json::Value>(contents).is_ok_and(|value| value.is_object())
    {
        return Err(AppError::SavePreferencesBackup(String::new()));
    }
    Ok(())
}

fn save_backup(path: &Path, write: impl FnOnce(&mut File) -> io::Result<()>) -> io::Result<()> {
    let parent = path.parent().ok_or(io::ErrorKind::InvalidInput)?;
    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(io::Error::other)?
        .as_nanos();
    let temporary = parent.join(format!(
        ".kesvio-backup-{}-{}.tmp",
        std::process::id(),
        nonce
    ));
    let mut file = File::options()
        .write(true)
        .create_new(true)
        .open(&temporary)?;
    let result = write(&mut file).and_then(|_| file.sync_all());
    drop(file);
    let result = result.and_then(|_| fs::rename(&temporary, path));
    if result.is_err() {
        let _ = fs::remove_file(temporary);
    }
    result
}

#[tauri::command]
pub(crate) async fn save_preferences_backup(
    app: tauri::AppHandle,
    contents: String,
) -> Result<bool, AppError> {
    validate_preferences_backup_contents(&contents)?;
    let Some(file) = app
        .dialog()
        .file()
        .set_title("Export settings")
        .set_file_name("kesvio-settings.json")
        .add_filter("JSON files", &["json"])
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let path = file
        .into_path()
        .map_err(|error| AppError::SavePreferencesBackup(error.to_string()))?;
    run_blocking("Preferences backup export", move || {
        save_backup(&path, |file| file.write_all(contents.as_bytes()))
            .map_err(|error| AppError::SavePreferencesBackup(error.to_string()))
    })
    .await??;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn backup_export_retains_previous_file_after_partial_write() {
        let temporary = tempfile::tempdir().unwrap();
        let target = temporary.path().join("settings.json");
        fs::write(&target, b"old-backup").unwrap();
        let result = save_backup(&target, |file| {
            file.write_all(b"partial")?;
            Err(io::ErrorKind::WriteZero.into())
        });
        assert!(result.is_err());
        assert_eq!(fs::read(&target).unwrap(), b"old-backup");
        assert_eq!(fs::read_dir(temporary.path()).unwrap().count(), 1);
        save_backup(&target, |file| file.write_all(b"new-backup")).unwrap();
        assert_eq!(fs::read(&target).unwrap(), b"new-backup");
        assert_eq!(fs::read_dir(temporary.path()).unwrap().count(), 1);
    }

    #[test]
    fn preference_backup_contents_must_be_a_bounded_json_object() {
        assert!(validate_preferences_backup_contents(r#"{"version":14}"#).is_ok());
        assert!(validate_preferences_backup_contents("").is_err());
        assert!(validate_preferences_backup_contents("[]").is_err());
        let large = format!(r#"{{"version":25,"history":"{}"}}"#, "x".repeat(1_100_000));
        assert!(validate_preferences_backup_contents(&large).is_ok());
        assert!(validate_preferences_backup_contents(
            &"x".repeat(MAX_PREFERENCES_BACKUP_BYTES + 1)
        )
        .is_err());
    }
}
