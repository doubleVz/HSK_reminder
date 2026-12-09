use std::sync::Mutex;
use std::time::Duration as StdDuration;

use chrono::{DateTime, Datelike, Duration, Local, NaiveTime, TimeZone, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use tauri::{AppHandle, Emitter, Manager};

use crate::core::db::DbState;
use crate::core::error::{AppError, AppResult};
use crate::core::window;

use super::models::{SchedulerScheduleConfig, SchedulerStatusDto, TriggerReviewPayload};

#[derive(Debug, Default)]
struct SchedulerRuntimeState {
    is_review_active: bool,
    is_paused: bool,
    pause_until: Option<DateTime<Utc>>,
    snooze_until: Option<DateTime<Utc>>,
    last_triggered_key: Option<String>,
}

pub struct SchedulerState(Mutex<SchedulerRuntimeState>);

impl SchedulerState {
    pub fn new() -> Self {
        Self(Mutex::new(SchedulerRuntimeState::default()))
    }

    pub fn set_review_active(&self, active: bool) -> AppResult<()> {
        let mut guard = self
            .0
            .lock()
            .map_err(|e| AppError::Unknown(format!("Lỗi khóa trạng thái scheduler: {e}")))?;
        guard.is_review_active = active;
        Ok(())
    }

    pub fn snooze(&self, minutes: i64) -> AppResult<()> {
        let mut guard = self
            .0
            .lock()
            .map_err(|e| AppError::Unknown(format!("Lỗi khóa trạng thái scheduler: {e}")))?;
        guard.snooze_until = Some(Utc::now() + Duration::minutes(minutes.max(1)));
        guard.is_review_active = false;
        Ok(())
    }

    pub fn toggle_pause_1h(&self) -> AppResult<bool> {
        let mut guard = self
            .0
            .lock()
            .map_err(|e| AppError::Unknown(format!("Lỗi khóa trạng thái scheduler: {e}")))?;
        let now = Utc::now();
        let currently_paused = guard.is_paused
            && guard.pause_until.map(|until| now < until).unwrap_or(true);

        if currently_paused {
            guard.is_paused = false;
            guard.pause_until = None;
        } else {
            guard.is_paused = true;
            guard.pause_until = Some(now + Duration::hours(1));
        }

        Ok(guard.is_paused)
    }

    pub fn status(&self) -> AppResult<SchedulerStatusDto> {
        let mut guard = self
            .0
            .lock()
            .map_err(|e| AppError::Unknown(format!("Lỗi khóa trạng thái scheduler: {e}")))?;
        let now = Utc::now();

        if guard.is_paused {
            if let Some(until) = guard.pause_until {
                if now >= until {
                    guard.is_paused = false;
                    guard.pause_until = None;
                }
            }
        }

        if let Some(until) = guard.snooze_until {
            if now >= until {
                guard.snooze_until = None;
            }
        }

        Ok(SchedulerStatusDto {
            is_paused: guard.is_paused,
            snooze_until: guard.snooze_until.map(|dt| dt.to_rfc3339()),
            is_review_active: guard.is_review_active,
        })
    }

    fn should_check_due_words(
        &self,
        now_local: DateTime<Local>,
        now_utc: DateTime<Utc>,
        config: &SchedulerScheduleConfig,
        persisted_trigger_key: Option<&str>,
    ) -> AppResult<Option<String>> {
        let mut guard = self
            .0
            .lock()
            .map_err(|e| AppError::Unknown(format!("Lỗi khóa trạng thái scheduler: {e}")))?;

        if guard.is_paused {
            if let Some(until) = guard.pause_until {
                if now_utc >= until {
                    guard.is_paused = false;
                    guard.pause_until = None;
                } else {
                    return Ok(None);
                }
            } else {
                return Ok(None);
            }
        }

        if let Some(until) = guard.snooze_until {
            if now_utc < until {
                return Ok(None);
            }
            guard.snooze_until = None;
        }

        if guard.is_review_active {
            return Ok(None);
        }

        let weekday = now_local.weekday().number_from_monday();
        if !config.schedule_days.contains(&weekday) {
            return Ok(None);
        }

        let current_hhmm = now_local.format("%H:%M").to_string();
        if !config.schedule_times.iter().any(|t| t == &current_hhmm) {
            return Ok(None);
        }

        let trigger_key = now_local.format("%Y-%m-%d %H:%M").to_string();
        if guard.last_triggered_key.as_deref() == Some(trigger_key.as_str())
            || persisted_trigger_key == Some(trigger_key.as_str())
        {
            guard.last_triggered_key = Some(trigger_key);
            return Ok(None);
        }

        Ok(Some(trigger_key))
    }

    fn mark_triggered(&self, trigger_key: String) -> AppResult<()> {
        let mut guard = self
            .0
            .lock()
            .map_err(|e| AppError::Unknown(format!("Lỗi khóa trạng thái scheduler: {e}")))?;
        guard.last_triggered_key = Some(trigger_key);
        guard.is_review_active = true;
        Ok(())
    }
}

fn table_exists(conn: &Connection, table: &str) -> bool {
    conn.query_row(
        "SELECT COUNT(*) > 0 FROM sqlite_master WHERE type='table' AND name=?1",
        [table],
        |row| row.get(0),
    )
    .unwrap_or(false)
}

fn get_device_pref(conn: &Connection, key: &str) -> Option<String> {
    if !table_exists(conn, "device_preferences") {
        return None;
    }
    conn.query_row(
        "SELECT value FROM device_preferences WHERE key = ?1",
        [key],
        |row| row.get(0),
    )
    .optional()
    .ok()
    .flatten()
}

const LAST_TRIGGER_PREF_KEY: &str = "last_scheduler_trigger_key";

fn save_last_triggered_key_conn(conn: &Connection, trigger_key: &str) -> AppResult<()> {
    if !table_exists(conn, "device_preferences") {
        return Ok(());
    }
    conn.execute(
        "INSERT INTO device_preferences (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![LAST_TRIGGER_PREF_KEY, trigger_key],
    )?;
    Ok(())
}

fn persist_last_triggered_key(app: &AppHandle, trigger_key: &str) {
    if let Some(db_state) = app.try_state::<DbState>() {
        let _ = db_state.with_conn(|conn| save_last_triggered_key_conn(conn, trigger_key));
    }
}

fn load_persisted_trigger_key(app: &AppHandle) -> Option<String> {
    let db_state = app.try_state::<DbState>()?;
    db_state
        .with_conn(|conn| Ok(get_device_pref(conn, LAST_TRIGGER_PREF_KEY)))
        .ok()
        .flatten()
}

pub fn get_always_on_top_pref(conn: &Connection) -> bool {
    get_device_pref(conn, "always_on_top")
        .map(|v| v != "0" && v.to_lowercase() != "false")
        .unwrap_or(true)
}

fn start_of_local_day_utc() -> String {
    let today = Local::now().date_naive();
    let midnight = today.and_time(NaiveTime::MIN);
    match Local.from_local_datetime(&midnight).single() {
        Some(local_dt) => local_dt.with_timezone(&Utc).to_rfc3339(),
        None => Utc::now().date_naive().and_time(NaiveTime::MIN).and_utc().to_rfc3339(),
    }
}

pub fn load_schedule_and_due_count(app: &AppHandle) -> AppResult<(SchedulerScheduleConfig, i64)> {
    let db_state = app
        .try_state::<DbState>()
        .ok_or_else(|| AppError::DbError("DbState chưa được khởi tạo.".to_string()))?;

    let now_iso = Utc::now().to_rfc3339();

    db_state.with_conn(|conn| {
        if !table_exists(conn, "user_settings") || !table_exists(conn, "srs_progress") {
            return Ok((SchedulerScheduleConfig::default(), 0));
        }

        let user_id = get_device_pref(conn, "active_user_id")
            .filter(|id| !id.trim().is_empty())
            .unwrap_or_else(|| "local_guest".to_string());

        let row: Option<(String, String, i64)> = conn
            .query_row(
                "SELECT schedule_times_json, schedule_days_json, new_words_per_day
                 FROM user_settings
                 WHERE user_id = ?1",
                [&user_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()?;

        let defaults = SchedulerScheduleConfig::default();
        let always_on_top = get_always_on_top_pref(conn);

        let config = match row {
            Some((times_json, days_json, new_words_per_day)) => SchedulerScheduleConfig {
                schedule_times: serde_json::from_str(&times_json).unwrap_or(defaults.schedule_times),
                schedule_days: serde_json::from_str(&days_json).unwrap_or(defaults.schedule_days),
                always_on_top,
                new_words_per_day,
            },
            None => SchedulerScheduleConfig {
                always_on_top,
                ..defaults
            },
        };

        let due_count: i64 = conn.query_row(
            "SELECT
                (SELECT COUNT(*)
                 FROM srs_progress s
                 INNER JOIN vocabularies v ON v.id = s.vocab_id
                 INNER JOIN decks d ON d.id = v.deck_id
                 WHERE s.user_id = ?1
                   AND d.is_active = 1
                   AND d.deleted_at IS NULL
                   AND v.deleted_at IS NULL
                   AND s.deleted_at IS NULL
                   AND s.status != 'new'
                   AND s.next_review_at <= ?2)
                +
                (SELECT COUNT(*)
                 FROM srs_progress s
                 INNER JOIN vocabularies v ON v.id = s.vocab_id
                 INNER JOIN decks d ON d.id = v.deck_id
                 WHERE s.user_id = ?1
                   AND d.is_active = 1
                   AND d.deleted_at IS NULL
                   AND v.deleted_at IS NULL
                   AND s.deleted_at IS NULL
                   AND v.image_data IS NOT NULL
                   AND TRIM(v.image_data) != ''
                   AND s.image_status != 'new'
                   AND COALESCE(s.image_next_review_at, s.next_review_at) <= ?2)",
            params![user_id, now_iso],
            |row| row.get(0),
        )?;

        let total_new_count: i64 = conn.query_row(
            "SELECT
                (SELECT COUNT(*)
                 FROM srs_progress s
                 INNER JOIN vocabularies v ON v.id = s.vocab_id
                 INNER JOIN decks d ON d.id = v.deck_id
                 WHERE s.user_id = ?1
                   AND d.is_active = 1
                   AND d.deleted_at IS NULL
                   AND v.deleted_at IS NULL
                   AND s.deleted_at IS NULL
                   AND s.status = 'new')
                +
                (SELECT COUNT(*)
                 FROM srs_progress s
                 INNER JOIN vocabularies v ON v.id = s.vocab_id
                 INNER JOIN decks d ON d.id = v.deck_id
                 WHERE s.user_id = ?1
                   AND d.is_active = 1
                   AND d.deleted_at IS NULL
                   AND v.deleted_at IS NULL
                   AND s.deleted_at IS NULL
                   AND v.image_data IS NOT NULL
                   AND TRIM(v.image_data) != ''
                   AND s.image_status = 'new')",
            params![user_id],
            |row| row.get(0),
        )?;

        let today_start = start_of_local_day_utc();
        let new_learned_today: i64 = conn.query_row(
            "SELECT COUNT(DISTINCT r1.vocab_id)
             FROM review_logs r1
             WHERE r1.user_id = ?1
               AND r1.reviewed_at >= ?2
               AND NOT EXISTS (
                   SELECT 1 FROM review_logs r2
                   WHERE r2.vocab_id = r1.vocab_id
                     AND r2.user_id = r1.user_id
                     AND r2.reviewed_at < ?2
               )",
            params![user_id, today_start],
            |row| row.get(0),
        )?;

        let available_new = total_new_count.min((config.new_words_per_day - new_learned_today).max(0));
        Ok((config, due_count + available_new))
    })
}

pub fn start_background_scheduler(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::time::sleep(StdDuration::from_secs(15)).await;

            let Some(scheduler_state) = app.try_state::<SchedulerState>() else {
                continue;
            };

            let Ok((config, total_due)) = load_schedule_and_due_count(&app) else {
                continue;
            };

            if total_due <= 0 {
                continue;
            }

            let now_local = Local::now();
            let now_utc = Utc::now();
            let persisted_trigger_key = load_persisted_trigger_key(&app);

            if let Ok(Some(trigger_key)) = scheduler_state.should_check_due_words(
                now_local,
                now_utc,
                &config,
                persisted_trigger_key.as_deref(),
            ) {
                if scheduler_state.mark_triggered(trigger_key.clone()).is_ok() {
                    persist_last_triggered_key(&app, &trigger_key);
                    let _ = window::show_review_window(&app, config.always_on_top);
                    let _ = app.emit(
                        "scheduler:trigger-review",
                        TriggerReviewPayload { manual: false },
                    );
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::{
        get_device_pref, save_last_triggered_key_conn, SchedulerScheduleConfig, SchedulerState,
        LAST_TRIGGER_PREF_KEY,
    };
    use chrono::{Datelike, Local, Utc};
    use rusqlite::Connection;

    #[test]
    fn prevents_duplicate_trigger_within_same_minute_even_across_state_restart() {
        let conn = Connection::open_in_memory().expect("open sqlite");
        conn.execute(
            "CREATE TABLE device_preferences (key TEXT PRIMARY KEY, value TEXT NOT NULL);",
            [],
        )
        .expect("create device_preferences");

        let now_local = Local::now();
        let now_utc = Utc::now();
        let hhmm = now_local.format("%H:%M").to_string();
        let weekday = now_local.weekday().number_from_monday();

        let config = SchedulerScheduleConfig {
            schedule_times: vec![hhmm],
            schedule_days: vec![weekday],
            always_on_top: true,
            new_words_per_day: 15,
        };

        let state1 = SchedulerState::new();
        let first = state1
            .should_check_due_words(now_local, now_utc, &config, None)
            .expect("check first");
        let trigger_key = first.expect("expected initial trigger");
        state1
            .mark_triggered(trigger_key.clone())
            .expect("mark triggered");
        save_last_triggered_key_conn(&conn, &trigger_key).expect("persist trigger key");

        // Second check in the same process within the same minute must be ignored
        let second = state1
            .should_check_due_words(now_local, now_utc, &config, None)
            .expect("check second");
        assert!(second.is_none());

        // Fresh SchedulerState (simulating app restart in the same minute) reading SQLite pref must also ignore
        let persisted = get_device_pref(&conn, LAST_TRIGGER_PREF_KEY);
        let state2 = SchedulerState::new();
        let after_restart = state2
            .should_check_due_words(now_local, now_utc, &config, persisted.as_deref())
            .expect("check after restart");
        assert!(after_restart.is_none());
    }
}
