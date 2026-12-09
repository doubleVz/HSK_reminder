use serde::Serialize;
use tauri::{AppHandle, Emitter, LogicalSize, Manager, Size, WebviewWindow, Window, WindowEvent};

use crate::features::scheduler::service::SchedulerState;

use super::error::{AppError, AppResult};

pub const MAIN_WINDOW_LABEL: &str = "main";
pub const MAIN_WIDTH: f64 = 1024.0;
pub const MAIN_HEIGHT: f64 = 720.0;
pub const REVIEW_WIDTH: f64 = 560.0;
pub const REVIEW_HEIGHT: f64 = 640.0;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrayNavigatePayload {
    pub route: String,
}

fn get_main_window(app: &AppHandle) -> AppResult<WebviewWindow> {
    app.get_webview_window(MAIN_WINDOW_LABEL)
        .ok_or_else(|| AppError::Unknown("Không tìm thấy cửa sổ chính HanziPop.".to_string()))
}

pub fn show_main_window(app: &AppHandle, route: Option<&str>) -> AppResult<()> {
    let win = get_main_window(app)?;
    win.set_always_on_top(false)?;
    win.set_size(Size::Logical(LogicalSize::new(MAIN_WIDTH, MAIN_HEIGHT)))?;
    win.center()?;
    win.unminimize()?;
    win.show()?;
    win.set_focus()?;

    if let Some(target_route) = route {
        app.emit(
            "tray:navigate",
            TrayNavigatePayload {
                route: target_route.to_string(),
            },
        )?;
    }

    Ok(())
}

pub fn show_review_window(app: &AppHandle, always_on_top: bool) -> AppResult<()> {
    let win = get_main_window(app)?;
    win.set_size(Size::Logical(LogicalSize::new(REVIEW_WIDTH, REVIEW_HEIGHT)))?;
    win.center()?;
    win.unminimize()?;
    win.show()?;
    win.set_always_on_top(always_on_top)?;
    win.set_focus()?;
    Ok(())
}

pub fn hide_to_tray(app: &AppHandle) -> AppResult<()> {
    let win = get_main_window(app)?;
    win.set_always_on_top(false)?;
    win.hide()?;
    Ok(())
}

pub fn toggle_window_visibility(app: &AppHandle) -> AppResult<bool> {
    let win = get_main_window(app)?;
    let is_visible = win.is_visible().unwrap_or(false);
    let is_minimized = win.is_minimized().unwrap_or(false);

    if is_visible && !is_minimized {
        if let Some(scheduler_state) = app.try_state::<SchedulerState>() {
            let _ = scheduler_state.set_review_active(false);
        }
        hide_to_tray(app)?;
        Ok(false)
    } else {
        win.unminimize()?;
        win.show()?;
        win.set_focus()?;
        Ok(true)
    }
}

pub fn handle_window_event(window: &Window, event: &WindowEvent) {
    if window.label() != MAIN_WINDOW_LABEL {
        return;
    }

    if let WindowEvent::CloseRequested { api, .. } = event {
        api.prevent_close();
        let _ = window.set_always_on_top(false);
        let _ = window.hide();
        if let Some(scheduler_state) = window.app_handle().try_state::<SchedulerState>() {
            let _ = scheduler_state.set_review_active(false);
        }
    }
}

#[tauri::command]
pub fn window_open_main(app: AppHandle, route: Option<String>) -> AppResult<()> {
    if let Some(scheduler_state) = app.try_state::<SchedulerState>() {
        let _ = scheduler_state.set_review_active(false);
    }
    show_main_window(&app, route.as_deref())
}

#[tauri::command]
pub fn window_open_review(app: AppHandle) -> AppResult<()> {
    show_review_window(&app, true)
}

#[tauri::command]
pub fn window_hide_to_tray(app: AppHandle) -> AppResult<()> {
    if let Some(scheduler_state) = app.try_state::<SchedulerState>() {
        let _ = scheduler_state.set_review_active(false);
    }
    hide_to_tray(&app)
}

#[tauri::command]
pub fn window_complete_review_and_hide(
    app: AppHandle,
    scheduler_state: tauri::State<'_, SchedulerState>,
) -> AppResult<()> {
    hide_to_tray(&app)?;
    scheduler_state.set_review_active(false)?;
    Ok(())
}
