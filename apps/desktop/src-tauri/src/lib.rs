pub mod core;
pub mod features;

use tauri::Manager;
use tauri_plugin_autostart::MacosLauncher;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--minimized"]),
        ))
        .setup(|app| {
            let (db_state, db_path_state) = core::db::init_database(app.handle())?;
            app.manage(db_state);
            app.manage(db_path_state);

            app.manage(features::scheduler::service::SchedulerState::new());

            core::tray::setup_tray(app.handle())?;
            features::scheduler::service::start_background_scheduler(app.handle().clone());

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
        ])
        .run(tauri::generate_context!())
        .expect("Lỗi nghiêm trọng khi khởi chạy ứng dụng HanziPop");
}
