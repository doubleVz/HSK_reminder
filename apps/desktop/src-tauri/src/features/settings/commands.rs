use tauri::AppHandle;
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use crate::core::error::{AppError, AppResult};
use crate::core::window;

pub const DEFAULT_TOGGLE_SHORTCUT: &str = "Ctrl+Shift+H";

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

pub fn apply_global_shortcut(app: &AppHandle, shortcut_raw: &str) -> AppResult<()> {
    let manager = app.global_shortcut();
    let _ = manager.unregister_all();

    let trimmed = shortcut_raw.trim();
    if trimmed.is_empty() {
        return Ok(());
    }

    let parsed: Shortcut = trimmed.parse().map_err(|err| {
        AppError::ValidationError(format!(
            "Phím tắt \"{trimmed}\" không hợp lệ (ví dụ hợp lệ: Ctrl+Shift+H, Alt+H, F9): {err}"
        ))
    })?;

    manager
        .on_shortcut(parsed, |app_handle, _shortcut, event| {
            if event.state == ShortcutState::Pressed {
                let _ = window::toggle_window_visibility(app_handle);
            }
        })
        .map_err(|err| {
            AppError::Unknown(format!(
                "Không thể đăng ký phím tắt \"{trimmed}\" (có thể đang trùng với ứng dụng khác trên Windows): {err}"
            ))
        })?;

    Ok(())
}

#[tauri::command]
pub fn settings_apply_global_shortcut(app: AppHandle, shortcut: String) -> AppResult<()> {
    apply_global_shortcut(&app, &shortcut)
}
