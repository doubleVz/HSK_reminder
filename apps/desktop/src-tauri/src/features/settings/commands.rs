use tauri::AppHandle;
use tauri_plugin_autostart::ManagerExt;

use crate::core::error::AppResult;

#[tauri::command]
pub fn settings_apply_autostart(app: AppHandle, enabled: bool) -> AppResult<()> {
    let autolaunch = app.autolaunch();
    if enabled {
        let _ = autolaunch.enable();
    } else {
        let _ = autolaunch.disable();
    }
    Ok(())
}
