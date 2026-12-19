use std::path::{Path, PathBuf};
use tauri::utils::config::AppDirectoriesOverride;

fn workspace(exe: &Path, local: &Path, webview: &Path) -> Option<PathBuf> {
    let root = exe.parent()?.parent()?;
    (root.is_absolute()
        && exe.parent()? == root.join("App")
        && local == root.join("LocalAppData")
        && webview == root.join("WebView2"))
    .then(|| local.join(super::BUNDLE_IDENTIFIER))
}

pub(crate) fn configure<R: tauri::Runtime>(context: &mut tauri::Context<R>) -> Option<bool> {
    let requested = std::env::var_os("KESVIO_TEST_WORKSPACE").map(PathBuf::from);
    let sandbox = (|| {
        workspace(
            &std::env::current_exe().ok()?,
            &PathBuf::from(std::env::var_os("LOCALAPPDATA")?),
            &PathBuf::from(std::env::var_os("WEBVIEW2_USER_DATA_FOLDER")?),
        )
    })();
    let sandbox = if let Some(root) = requested {
        let local = root.join("LocalAppData");
        let exe = std::env::current_exe().ok()?;
        if std::env::var_os("LOCALAPPDATA")? != local.as_os_str()
            || !root.starts_with(std::env::temp_dir())
        {
            return None;
        }
        Some(workspace(&exe, &local, &root.join("WebView2"))?)
    } else {
        sandbox
    };
    let root = sandbox
        .or_else(|| cfg!(debug_assertions).then(|| PathBuf::from("$LOCALDATA/keskiyo.kesvio.dev")));
    if let Some(root) = root {
        context.config_mut().app.app_directories_override =
            Some(AppDirectoriesOverride::Root(root));
        return Some(true);
    }
    Some(false)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_a_matching_workspace_can_select_the_isolated_root() {
        let root = tempfile::tempdir().unwrap();
        let exe = root.path().join("App/app.exe");
        let local = root.path().join("LocalAppData");
        let webview = root.path().join("WebView2");
        assert_eq!(
            workspace(&exe, &local, &webview),
            Some(local.join("keskiyo.kesvio"))
        );
        assert!(workspace(&exe, root.path(), &webview).is_none());
        assert!(workspace(&exe, &local, root.path()).is_none());
        assert!(workspace(&root.path().join("other/app.exe"), &local, &webview).is_none());
    }
}
