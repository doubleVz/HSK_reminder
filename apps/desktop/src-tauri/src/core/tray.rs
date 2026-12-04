use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, Wry};

use crate::features::scheduler::models::TriggerReviewPayload;
use crate::features::scheduler::service::SchedulerState;

use super::error::AppResult;
use super::window;

const MENU_REVIEW_NOW: &str = "review_now";
const MENU_OPEN_DASHBOARD: &str = "open_dashboard";
const MENU_TOGGLE_PAUSE: &str = "toggle_pause";
const MENU_OPEN_SETTINGS: &str = "open_settings";
const MENU_QUIT_APP: &str = "quit_app";

pub struct TrayState {
    pub toggle_pause_item: MenuItem<Wry>,
}

pub fn setup_tray(app: &AppHandle) -> AppResult<()> {
    let review_now = MenuItem::with_id(
        app,
        MENU_REVIEW_NOW,
        "Ôn tập ngay bây giờ",
        true,
        None::<&str>,
    )?;
    let open_dashboard = MenuItem::with_id(
        app,
        MENU_OPEN_DASHBOARD,
        "Mở Dashboard",
        true,
        None::<&str>,
    )?;
    let toggle_pause = MenuItem::with_id(
        app,
        MENU_TOGGLE_PAUSE,
        "Tạm dừng nhắc nhở (1 giờ)",
        true,
        None::<&str>,
    )?;
    let open_settings = MenuItem::with_id(
        app,
        MENU_OPEN_SETTINGS,
        "Cài đặt",
        true,
        None::<&str>,
    )?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit_app = MenuItem::with_id(
        app,
        MENU_QUIT_APP,
        "Thoát ứng dụng",
        true,
        None::<&str>,
    )?;

    let menu = Menu::with_items(
        app,
        &[
            &review_now,
            &open_dashboard,
            &toggle_pause,
            &open_settings,
            &separator,
            &quit_app,
        ],
    )?;

    app.manage(TrayState {
        toggle_pause_item: toggle_pause,
    });

    let mut builder = TrayIconBuilder::with_id("main-tray")
        .tooltip("HanziPop — Ôn tập từ vựng tiếng Trung")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app_handle, event| match event.id.as_ref() {
            MENU_REVIEW_NOW => {
                if let Some(scheduler_state) = app_handle.try_state::<SchedulerState>() {
                    let _ = scheduler_state.set_review_active(true);
                }
                let _ = window::show_review_window(app_handle, true);
                let _ = app_handle.emit(
                    "scheduler:trigger-review",
                    TriggerReviewPayload { manual: true },
                );
            }
            MENU_OPEN_DASHBOARD => {
                if let Some(scheduler_state) = app_handle.try_state::<SchedulerState>() {
                    let _ = scheduler_state.set_review_active(false);
                }
                let _ = window::show_main_window(app_handle, Some("/dashboard"));
            }
            MENU_TOGGLE_PAUSE => {
                if let Some(scheduler_state) = app_handle.try_state::<SchedulerState>() {
                    if let Ok(next_paused) = scheduler_state.toggle_pause_1h() {
                        if let Some(tray_state) = app_handle.try_state::<TrayState>() {
                            let next_label = if next_paused {
                                "Tiếp tục nhắc nhở"
                            } else {
                                "Tạm dừng nhắc nhở (1 giờ)"
                            };
                            let _ = tray_state.toggle_pause_item.set_text(next_label);
                        }
                    }
                }
            }
            MENU_OPEN_SETTINGS => {
                if let Some(scheduler_state) = app_handle.try_state::<SchedulerState>() {
                    let _ = scheduler_state.set_review_active(false);
                }
                let _ = window::show_main_window(app_handle, Some("/settings"));
            }
            MENU_QUIT_APP => {
                app_handle.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app_handle = tray.app_handle();
                if let Some(scheduler_state) = app_handle.try_state::<SchedulerState>() {
                    let _ = scheduler_state.set_review_active(false);
                }
                let _ = window::show_main_window(app_handle, None);
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    Ok(())
}
