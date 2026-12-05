use super::{menu::build_menu, model::TrayModel, model::TrayModelState, scan, TRAY_ID};
use crate::error::AppError;
use tauri::{AppHandle, Manager};

pub(super) async fn update(
    app: &AppHandle,
    change: impl FnOnce(&mut TrayModel) + Send + 'static,
) -> Result<(), AppError> {
    let (sender, mut receiver) = tauri::async_runtime::channel(1);
    let handle = app.clone();
    app.run_on_main_thread(move || {
        let result = update_on_main(&handle, change);
        if let Err(error) = &result {
            log::error!("Could not update the tray menu: {error}");
        }
        let _ = sender.try_send(result);
    })
    .map_err(|error| error.to_string())?;
    receiver
        .recv()
        .await
        .ok_or_else(|| AppError::Other("Tray menu update interrupted".into()))?
        .map_err(AppError::Other)
}

fn update_on_main(app: &AppHandle, change: impl FnOnce(&mut TrayModel)) -> Result<(), String> {
    let state = app
        .try_state::<TrayModelState>()
        .ok_or_else(|| "Tray menu state is unavailable".to_owned())?;
    state.apply(change, |model| {
        let tray = app
            .tray_by_id(TRAY_ID)
            .ok_or_else(|| "Tray icon is unavailable".to_owned())?;
        let item = scan::create_item(app).map_err(|error| error.to_string())?;
        let menu = build_menu(app, model, &item).map_err(|error| error.to_string())?;
        tray.set_menu(Some(menu))
            .map_err(|error| error.to_string())?;
        scan::remember_item(app, item);
        Ok(())
    })
}
