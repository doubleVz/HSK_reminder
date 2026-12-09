pub mod core;
pub mod features;

use tauri::Manager;
use tauri_plugin_autostart::MacosLauncher;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            let launched_minimized = args.iter().any(|arg| arg == "--minimized");
            if launched_minimized {
                return;
            }

            let is_review_active = app
                .try_state::<features::scheduler::service::SchedulerState>()
                .and_then(|state| state.status().ok())
                .map(|status| status.is_review_active)
                .unwrap_or(false);

            if is_review_active {
                if let Some(win) = app.get_webview_window(core::window::MAIN_WINDOW_LABEL) {
                    let _ = win.unminimize();
                    let _ = win.show();
                    let _ = win.set_focus();
                }
            } else {
                let _ = core::window::show_main_window(app, None);
            }
        }))
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--minimized"]),
        ))
        .setup(|app| {
            let (db_state, db_path_state) = core::db::init_database(app.handle())?;
            let initial_shortcut = db_state
                .with_conn(|conn| {
                    let has_pref_table: bool = conn
                        .query_row(
                            "SELECT COUNT(*) > 0 FROM sqlite_master WHERE type='table' AND name='device_preferences'",
                            [],
                            |row| row.get(0),
                        )
                        .unwrap_or(false);
                    if !has_pref_table {
                        return Ok(features::settings::commands::DEFAULT_TOGGLE_SHORTCUT.to_string());
                    }
                    let val: Option<String> = conn
                        .query_row(
                            "SELECT value FROM device_preferences WHERE key = 'toggle_window_shortcut'",
                            [],
                            |row| row.get(0),
                        )
                        .ok();
                    Ok(val.unwrap_or_else(|| {
                        features::settings::commands::DEFAULT_TOGGLE_SHORTCUT.to_string()
                    }))
                })
                .unwrap_or_else(|_| {
                    features::settings::commands::DEFAULT_TOGGLE_SHORTCUT.to_string()
                });

            app.manage(db_state);
            app.manage(db_path_state);

            app.manage(features::scheduler::service::SchedulerState::new());

            core::tray::setup_tray(app.handle())?;
            features::scheduler::service::start_background_scheduler(app.handle().clone());
            let _ = features::settings::commands::apply_global_shortcut(
                app.handle(),
                &initial_shortcut,
            );

            let start_minimized = std::env::args().any(|arg| arg == "--minimized");
            if start_minimized {
                let _ = core::window::hide_to_tray(app.handle());
            }

            Ok(())
        })
        .on_window_event(core::window::handle_window_event)
        .invoke_handler(tauri::generate_handler![
            core::db::db_get_health,
            core::window::window_open_main,
            core::window::window_open_review,
            core::window::window_hide_to_tray,
            core::window::window_complete_review_and_hide,
            features::db_bridge::commands::db_initialize_schema,
            features::db_bridge::commands::db_query,
            features::db_bridge::commands::db_execute,
            features::db_bridge::commands::db_execute_batch,
            features::scheduler::commands::scheduler_snooze,
            features::scheduler::commands::scheduler_get_status,
            features::scheduler::commands::scheduler_set_review_active,
            features::scheduler::commands::scheduler_trigger_now,
            features::settings::commands::settings_apply_autostart,
            features::settings::commands::settings_apply_global_shortcut,
        ])
        .run(tauri::generate_context!())
        .expect("Lỗi nghiêm trọng khi khởi chạy ứng dụng HanziPop");
}
