use crate::error::AppError;
use crate::platform::windows::browser_cache;
use std::sync::mpsc;
use std::time::Duration;

#[tauri::command]
pub(crate) async fn clear_browser_cache(window: tauri::WebviewWindow) -> Result<bool, AppError> {
    let (send, recv) = mpsc::sync_channel(1);
    if window
        .with_webview(move |view| {
            if browser_cache::clear(&view, send.clone()).is_err() {
                let _ = send.try_send(false);
            }
        })
        .is_err()
    {
        return Ok(false);
    }
    super::run_blocking("clear browser cache", move || {
        recv.recv_timeout(Duration::from_secs(20)).unwrap_or(false)
    })
    .await
}

#[tauri::command]
pub(crate) async fn measure_browser_cache(app: tauri::AppHandle) -> Result<Option<u64>, AppError> {
    use tauri::Manager;
    let Ok(root) = app.path().app_local_data_dir() else {
        return Ok(None);
    };
    if std::env::var_os("WEBVIEW2_USER_DATA_FOLDER").is_some() {
        return Ok(None);
    }
    super::run_blocking("measure browser cache", move || disk_bytes(&root)).await
}

fn disk_bytes(root: &std::path::Path) -> Option<u64> {
    use std::os::windows::fs::MetadataExt;
    let mut path = root.to_path_buf();
    for component in ["EBWebView", "Default", "Cache"] {
        path.push(component);
        let meta = std::fs::symlink_metadata(&path).ok()?;
        if !meta.is_dir() || meta.file_attributes() & 0x400 != 0 {
            return None;
        }
    }
    let mut total = 0u64;
    for (index, item) in walkdir::WalkDir::new(path)
        .follow_links(false)
        .into_iter()
        .enumerate()
    {
        let item = item.ok()?;
        if index >= 32768 || item.depth() > 12 {
            return None;
        }
        let meta = item.metadata().ok()?;
        if meta.file_attributes() & 0x400 != 0 {
            return None;
        }
        if meta.is_file() {
            total = total.checked_add(meta.len())?;
        }
    }
    Some(total)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    #[test]
    fn only_disk_cache_is_measured() {
        let temp = tempfile::tempdir().unwrap();
        let profile = temp.path().join("EBWebView/Default");
        assert_eq!(disk_bytes(temp.path()), None);
        fs::create_dir_all(profile.join("Cache/Cache_Data")).unwrap();
        fs::write(profile.join("Cache/Cache_Data/entry"), "123").unwrap();
        fs::write(profile.join("Local Storage"), "user").unwrap();
        fs::write(profile.join("Code Cache"), "other").unwrap();
        assert_eq!(disk_bytes(temp.path()), Some(3));
    }
}
