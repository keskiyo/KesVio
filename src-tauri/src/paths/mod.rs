mod adopt;
mod icons;
mod layout;
mod migration;
mod profile;
mod validation;
pub(crate) use profile::configure;

use std::path::PathBuf;
use tauri::{AppHandle, Manager, Runtime};

const DATA_DIRECTORY: &str = "data";
const LOG_DIRECTORY: &str = "logs";
const BUNDLE_IDENTIFIER: &str = "keskiyo.kesvio";

#[derive(Clone, Debug, Default)]
pub(crate) struct Locations {
    root: Option<PathBuf>,
}

impl Locations {
    pub(crate) fn data(&self) -> Option<PathBuf> {
        self.root.as_ref().map(|root| root.join(DATA_DIRECTORY))
    }

    pub(crate) fn logs(&self) -> Option<PathBuf> {
        self.root.as_ref().map(|root| root.join(LOG_DIRECTORY))
    }
}

pub(crate) fn data_dir<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<PathBuf> {
    match resolved_directory(app, Locations::data) {
        Some(directory) => Ok(directory),
        None => Err(tauri::Error::Io(std::io::ErrorKind::NotConnected.into())),
    }
}

pub(crate) fn log_dir<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<PathBuf> {
    match resolved_directory(app, Locations::logs) {
        Some(directory) => Ok(directory),
        None => Err(tauri::Error::Io(std::io::ErrorKind::NotConnected.into())),
    }
}

pub(crate) fn report_dir() -> Option<PathBuf> {
    let local = PathBuf::from(std::env::var_os("LOCALAPPDATA")?);
    Some(local.join(if cfg!(debug_assertions) {
        "keskiyo.kesvio.dev"
    } else {
        BUNDLE_IDENTIFIER
    }))
}

pub(crate) fn prepare<R: Runtime>(app: &AppHandle<R>, isolated: bool) -> std::io::Result<()> {
    let root = app
        .path()
        .app_local_data_dir()
        .map_err(std::io::Error::other)?;
    if let Some(requested) = std::env::var_os("KESVIO_TEST_WORKSPACE") {
        if !isolated
            || root
                != PathBuf::from(requested)
                    .join("LocalAppData")
                    .join(BUNDLE_IDENTIFIER)
        {
            return Err(std::io::ErrorKind::Interrupted.into());
        }
    }
    let legacy = if cfg!(debug_assertions) {
        root.clone()
    } else {
        std::env::current_exe()?.with_file_name("KesVioData")
    };
    let roaming = app.path().app_data_dir().map_err(std::io::Error::other)?;
    let lease = layout::prepare(
        &root,
        &legacy,
        &roaming,
        isolated,
        isolated || crate::platform::windows::storage_prompt::updating(),
    )?;
    app.manage(lease);
    app.manage(Locations { root: Some(root) });
    Ok(())
}

pub(crate) fn remove_retired_documents<R: Runtime>(app: &AppHandle<R>) {
    let Ok(directory) = data_dir(app) else {
        return;
    };
    let removed = adopt::remove_retired_documents(&directory);
    if removed > 0 {
        log::info!("Removed {removed} stored files no longer written by this version");
    }
}

fn resolved_directory<R: Runtime>(
    app: &AppHandle<R>,
    directory: fn(&Locations) -> Option<PathBuf>,
) -> Option<PathBuf> {
    managed_directory(app.try_state::<Locations>().as_deref(), directory)
}

fn managed_directory(
    locations: Option<&Locations>,
    directory: fn(&Locations) -> Option<PathBuf>,
) -> Option<PathBuf> {
    directory(locations?)
}

#[cfg(test)]
mod tests;
