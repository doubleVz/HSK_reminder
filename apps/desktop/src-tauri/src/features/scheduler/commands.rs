use tauri::{AppHandle, Emitter, State};

use crate::core::db::DbState;
use crate::core::error::AppResult;
use crate::core::window;

use super::models::{SchedulerStatusDto, TriggerReviewPayload};
use super::service::{get_always_on_top_pref, SchedulerState};

#[tauri::command]
pub fn scheduler_snooze(
    app: AppHandle,
    scheduler_state: State<'_, SchedulerState>,
    minutes: i64,
) -> AppResult<()> {
    scheduler_state.snooze(minutes)?;
    window::hide_to_tray(&app)?;
    Ok(())
}

#[tauri::command]
pub fn scheduler_get_status(
    scheduler_state: State<'_, SchedulerState>,
) -> AppResult<SchedulerStatusDto> {
    scheduler_state.status()
}

#[tauri::command]
pub fn scheduler_set_review_active(
    scheduler_state: State<'_, SchedulerState>,
    active: bool,
) -> AppResult<()> {
    scheduler_state.set_review_active(active)
}

#[tauri::command]
pub fn scheduler_trigger_now(
    app: AppHandle,
    db_state: State<'_, DbState>,
    scheduler_state: State<'_, SchedulerState>,
) -> AppResult<()> {
    let always_on_top = db_state.with_conn(|conn| Ok(get_always_on_top_pref(conn)))?;

    scheduler_state.set_review_active(true)?;
    window::show_review_window(&app, always_on_top)?;
    app.emit(
        "scheduler:trigger-review",
        TriggerReviewPayload { manual: true },
    )?;
    Ok(())
}
