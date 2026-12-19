#![deny(unreachable_pub)]
#![deny(clippy::string_slice)]

mod app_state;
mod catalog;
mod commands;
mod diagnostics;
mod error;
mod lifecycle;
mod paths;
mod platform;

use std::sync::Arc;
use tauri::Manager;

use app_state::AppState;
use lifecycle::window_state;
use platform::windows::process_priority;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let lifecycle = Arc::new(lifecycle::LifecycleState::default());
    let starts_hidden_from_autostart = lifecycle::starts_hidden_from_autostart(std::env::args_os());
    let window_lifecycle = Arc::clone(&lifecycle);
    let tray_lifecycle = Arc::clone(&lifecycle);
    let setup_lifecycle = Arc::clone(&lifecycle);
    let mut context = tauri::generate_context!();
    let Some(isolated) = paths::configure(&mut context) else {
        return;
    };
    let (log_plugin, log_sink) = diagnostics::plugin(None);
    let mut builder = tauri::Builder::default().plugin(log_plugin);
    #[cfg(desktop)]
    {
        builder = builder
            .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
                let shown = lifecycle::should_show_on_second_instance(args);
                log::info!("Second instance forwarded to this process: shown={shown}");
                if shown {
                    lifecycle::show_main_window(app);
                }
            }))
            .plugin(tauri_plugin_updater::Builder::new().build())
            .plugin(tauri_plugin_process::init());
    }
    let app = builder
        .manage(AppState::default())
        .manage(Arc::clone(&lifecycle))
        .plugin(tauri_plugin_dialog::init())
        .on_window_event(move |window, event| {
            if window.label() != "main" {
                return;
            }
            match event {
                tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_) => {
                    window_state::remember(window.app_handle(), &window_lifecycle);
                    window_state::persist_when_settled(window.app_handle(), &window_lifecycle);
                }
                tauri::WindowEvent::CloseRequested { api, .. } => {
                    window_state::remember(window.app_handle(), &window_lifecycle);
                    window_state::persist(window.app_handle(), &window_lifecycle);
                    if window_lifecycle.should_hide_on_close() {
                        api.prevent_close();
                        let _ = window.hide();
                        lifecycle::enter_background(window.app_handle());
                    }
                }
                _ => {}
            }
        })
        .setup(move |app| {
            diagnostics::install_panic_hook();
            paths::remove_retired_documents(app.handle());
            if let Ok(log_dir) = paths::log_dir(app.handle()) {
                log_sink.attach(&log_dir);
                let pruned = diagnostics::prune_expired_logs(
                    &log_dir,
                    std::time::SystemTime::now(),
                    diagnostics::MAX_LOG_AGE,
                );
                log::info!(
                    "KesVio {} starting on {}: log retention {} hours, {} expired files removed, {} could not be removed",
                    app.package_info().version,
                    std::env::consts::OS,
                    diagnostics::MAX_LOG_AGE.as_secs() / (60 * 60),
                    pruned.removed,
                    pruned.failed
                );
                match diagnostics::RetentionWorker::start(log_dir) {
                    Some(worker) => {
                        app.manage(worker);
                    }
                    None => log::warn!("Log retention worker could not start"),
                }
            }
            if let Ok(data_dir) = paths::data_dir(app.handle()) {
                log::info!("Data folder: {}", data_dir.display());
            }
            let tray_ready = match lifecycle::setup_tray(app.handle(), Arc::clone(&tray_lifecycle))
            {
                Ok(()) => true,
                Err(error) => {
                    log::error!("Could not create the system tray: {error}");
                    false
                }
            };
            let stay_hidden =
                lifecycle::should_hide_on_autostart(starts_hidden_from_autostart, tray_ready);
            if stay_hidden {
                setup_lifecycle.begin_quiet_start();
                process_priority::set_own_priority(process_priority::OwnPriority::BelowNormal);
                log::info!("Quiet start: hidden autostart, startup scan deferred");
            }
            lifecycle::apply_backdrop(app.handle(), &setup_lifecycle);
            lifecycle::prepare_main_window(app, &setup_lifecycle, stay_hidden);
            lifecycle::start_background_initialization(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::catalog::get_apps,
            commands::catalog::refresh_apps,
            commands::catalog::force_full_scan,
            commands::catalog::reset_catalog_cache,
            commands::icons::clear_icon_cache,
            commands::icons::hydrate_visible_icons,
            commands::catalog::start_background_sync,
            commands::settings::cancel_scan,
            commands::launch::launch_app,
            commands::launch::launch_app_elevated,
            commands::launch::can_launch_elevated,
            commands::close::close_apps,
            commands::details::get_app_details,
            commands::details::open_app_folder,
            commands::details::measure_app_folder,
            commands::settings::get_system_settings,
            commands::drive_offer::get_untracked_removable_drives,
            commands::settings::set_scan_settings,
            commands::settings::set_close_behavior,
            commands::shortcut::set_global_shortcut,
            commands::settings::set_startup_enabled,
            commands::backup::save_preferences_backup,
            commands::links::open_telegram,
            commands::links::open_github,
            commands::links::open_apps_settings,
            commands::links::open_release,
            commands::links::stale_copy_status,
            commands::links::open_installed_copy,
            commands::diagnostics::log_client_error,
            commands::diagnostics::export_diagnostics_log,
            commands::diagnostics::preview_diagnostics_log,
            commands::tray::set_tray_scenarios,
            commands::tray::set_tray_favorites,
            commands::tray::set_tray_pins,
            commands::tray::set_tray_running,
            commands::tray::set_tray_scan_state,
            commands::tray::take_tray_search_intent,
            commands::tray::take_tray_view_intent,
            commands::browser_cache::measure_browser_cache,
            commands::browser_cache::clear_browser_cache,
            commands::window::get_window_backdrop
        ])
        .build(context)
        .expect("error while building tauri application");
    while let Err(error) = paths::prepare(app.handle(), isolated) {
        log::error!("Storage preparation failed: {:?}", error.kind());
        if error.kind() == std::io::ErrorKind::Interrupted
            || !platform::windows::storage_prompt::retry()
        {
            return;
        }
    }
    app.run(|_, _| {});
}
