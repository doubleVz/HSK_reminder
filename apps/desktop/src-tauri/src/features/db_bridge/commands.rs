use chrono::Utc;
use rusqlite::types::{ToSql, Value as SqlValue, ValueRef};
use rusqlite::{Connection, Transaction};
use serde_json::{Map, Number, Value as JsonValue};
use tauri::State;
use uuid::Uuid;

use crate::core::db::DbState;
use crate::core::error::{AppError, AppResult};

use super::models::{ExecuteResultDto, SqlStatementDto};

fn json_to_sql_value(value: &JsonValue) -> AppResult<SqlValue> {
    match value {
        JsonValue::Null => Ok(SqlValue::Null),
        JsonValue::Bool(b) => Ok(SqlValue::Integer(if *b { 1 } else { 0 })),
        JsonValue::Number(n) => {
            if let Some(i) = n.as_i64() {
                Ok(SqlValue::Integer(i))
            } else if let Some(f) = n.as_f64() {
                Ok(SqlValue::Real(f))
            } else {
                Err(AppError::ValidationError(format!(
                    "Giá trị số SQL không hợp lệ: {n}"
                )))
            }
        }
        JsonValue::String(s) => Ok(SqlValue::Text(s.clone())),
        _ => Err(AppError::ValidationError(
            "Tham số SQL chỉ hỗ trợ kiểu nguyên thủy (null, bool, number, string).".to_string(),
        )),
    }
}

fn sql_ref_to_json(value: ValueRef<'_>) -> JsonValue {
    match value {
        ValueRef::Null => JsonValue::Null,
        ValueRef::Integer(i) => JsonValue::Number(Number::from(i)),
        ValueRef::Real(f) => Number::from_f64(f)
            .map(JsonValue::Number)
            .unwrap_or(JsonValue::Null),
        ValueRef::Text(bytes) => {
            JsonValue::String(String::from_utf8_lossy(bytes).to_string())
        }
        ValueRef::Blob(bytes) => JsonValue::String(format!("blob:{}bytes", bytes.len())),
    }
}

fn convert_params(values: &[JsonValue]) -> AppResult<Vec<SqlValue>> {
    values.iter().map(json_to_sql_value).collect()
}

fn get_table_columns(tx: &Transaction<'_>, table: &str) -> AppResult<Vec<(String, i64)>> {
    let pragma = format!("PRAGMA table_info({table})");
    let mut stmt = tx.prepare(&pragma)?;
    let rows = stmt.query_map([], |row| {
        let name: String = row.get(1)?;
        let pk: i64 = row.get(5)?;
        Ok((name, pk))
    })?;
    Ok(rows.collect::<Result<Vec<_>, _>>()?)
}

fn ensure_missing_columns(
    tx: &Transaction<'_>,
    table: &str,
    expected_columns: &[(&str, &str)],
    fallback_timestamp: &str,
) -> AppResult<()> {
    let existing = get_table_columns(tx, table)?;
    if existing.is_empty() {
        return Ok(());
    }

    for (col_name, col_def) in expected_columns {
        if !existing.iter().any(|(name, _)| name == col_name) {
            let alter_sql = format!("ALTER TABLE {table} ADD COLUMN {col_name} {col_def}");
            tx.execute_batch(&alter_sql)?;
            if *col_name == "created_at" || *col_name == "updated_at" {
                let backfill = format!(
                    "UPDATE {table} SET {col_name} = ?1 WHERE {col_name} = '' OR {col_name} IS NULL"
                );
                tx.execute(&backfill, [fallback_timestamp])?;
            }
        }
    }

    Ok(())
}

fn reconcile_legacy_tables(tx: &Transaction<'_>, now_iso: &str) -> AppResult<()> {
    ensure_missing_columns(
        tx,
        "decks",
        &[
            ("user_id", "TEXT NOT NULL DEFAULT 'local_guest'"),
            ("name", "TEXT NOT NULL DEFAULT ''"),
            ("description", "TEXT DEFAULT ''"),
            ("source", "TEXT NOT NULL DEFAULT 'user'"),
            ("is_active", "INTEGER NOT NULL DEFAULT 1"),
            ("created_at", "TEXT NOT NULL DEFAULT ''"),
            ("updated_at", "TEXT NOT NULL DEFAULT ''"),
            ("deleted_at", "TEXT"),
        ],
        now_iso,
    )?;

    ensure_missing_columns(
        tx,
        "vocabularies",
        &[
            ("deck_id", "TEXT NOT NULL DEFAULT ''"),
            ("user_id", "TEXT NOT NULL DEFAULT 'local_guest'"),
            ("hanzi", "TEXT NOT NULL DEFAULT ''"),
            ("traditional", "TEXT"),
            ("pinyin", "TEXT NOT NULL DEFAULT ''"),
            ("meaning_vi", "TEXT NOT NULL DEFAULT ''"),
            ("example_cn", "TEXT"),
            ("example_vi", "TEXT"),
            ("hsk_level", "INTEGER"),
            ("image_data", "TEXT"),
            ("created_at", "TEXT NOT NULL DEFAULT ''"),
            ("updated_at", "TEXT NOT NULL DEFAULT ''"),
            ("deleted_at", "TEXT"),
        ],
        now_iso,
    )?;

    // Ensure srs_progress uses vocab_id TEXT PRIMARY KEY and includes deleted_at + sync fields.
    let srs_cols = get_table_columns(tx, "srs_progress")?;
    if !srs_cols.is_empty() {
        let has_vocab_id_pk = srs_cols
            .iter()
            .any(|(name, pk)| name == "vocab_id" && *pk > 0);

        if has_vocab_id_pk {
            ensure_missing_columns(
                tx,
                "srs_progress",
                &[
                    ("user_id", "TEXT NOT NULL DEFAULT 'local_guest'"),
                    ("status", "TEXT NOT NULL DEFAULT 'new'"),
                    ("ease_factor", "REAL NOT NULL DEFAULT 2.5"),
                    ("interval_days", "REAL NOT NULL DEFAULT 0"),
                    ("repetitions", "INTEGER NOT NULL DEFAULT 0"),
                    ("lapses", "INTEGER NOT NULL DEFAULT 0"),
                    ("next_review_at", "TEXT NOT NULL DEFAULT ''"),
                    ("last_reviewed_at", "TEXT"),
                    ("image_status", "TEXT NOT NULL DEFAULT 'new'"),
                    ("image_ease_factor", "REAL NOT NULL DEFAULT 2.5"),
                    ("image_interval_days", "REAL NOT NULL DEFAULT 0"),
                    ("image_repetitions", "INTEGER NOT NULL DEFAULT 0"),
                    ("image_lapses", "INTEGER NOT NULL DEFAULT 0"),
                    ("image_next_review_at", "TEXT"),
                    ("image_last_reviewed_at", "TEXT"),
                    ("updated_at", "TEXT NOT NULL DEFAULT ''"),
                    ("deleted_at", "TEXT"),
                ],
                now_iso,
            )?;
        } else {
            // Migrate pre-monorepo srs_progress layout (where vocab_id was not PRIMARY KEY) safely.
            let has_col = |target: &str| srs_cols.iter().any(|(n, _)| n == target);
            let select_col = |target: &str, fallback_expr: &str| {
                if has_col(target) {
                    target.to_string()
                } else {
                    fallback_expr.to_string()
                }
            };

            tx.execute_batch(
                "CREATE TABLE srs_progress_migrated (
                    vocab_id TEXT PRIMARY KEY REFERENCES vocabularies(id),
                    user_id TEXT NOT NULL DEFAULT 'local_guest',
                    status TEXT NOT NULL DEFAULT 'new',
                    ease_factor REAL NOT NULL DEFAULT 2.5,
                    interval_days REAL NOT NULL DEFAULT 0,
                    repetitions INTEGER NOT NULL DEFAULT 0,
                    lapses INTEGER NOT NULL DEFAULT 0,
                    next_review_at TEXT NOT NULL,
                    last_reviewed_at TEXT,
                    image_status TEXT NOT NULL DEFAULT 'new',
                    image_ease_factor REAL NOT NULL DEFAULT 2.5,
                    image_interval_days REAL NOT NULL DEFAULT 0,
                    image_repetitions INTEGER NOT NULL DEFAULT 0,
                    image_lapses INTEGER NOT NULL DEFAULT 0,
                    image_next_review_at TEXT,
                    image_last_reviewed_at TEXT,
                    updated_at TEXT NOT NULL,
                    deleted_at TEXT
                );",
            )?;

            if has_col("vocab_id") {
                let copy_sql = format!(
                    "INSERT OR REPLACE INTO srs_progress_migrated (
                        vocab_id, user_id, status, ease_factor, interval_days,
                        repetitions, lapses, next_review_at, last_reviewed_at,
                        image_status, image_ease_factor, image_interval_days,
                        image_repetitions, image_lapses, image_next_review_at, image_last_reviewed_at,
                        updated_at, deleted_at
                    )
                    SELECT
                        CAST(vocab_id AS TEXT),
                        {user_id},
                        {status},
                        {ease_factor},
                        {interval_days},
                        {repetitions},
                        {lapses},
                        {next_review_at},
                        {last_reviewed_at},
                        'new',
                        2.5,
                        0,
                        0,
                        0,
                        {next_review_at},
                        NULL,
                        {updated_at},
                        {deleted_at}
                    FROM srs_progress
                    WHERE vocab_id IS NOT NULL",
                    user_id = select_col("user_id", "'local_guest'"),
                    status = select_col("status", "'new'"),
                    ease_factor = select_col("ease_factor", "2.5"),
                    interval_days = select_col("interval_days", "0"),
                    repetitions = select_col("repetitions", "0"),
                    lapses = select_col("lapses", "0"),
                    next_review_at = select_col("next_review_at", &format!("'{now_iso}'")),
                    last_reviewed_at = select_col("last_reviewed_at", "NULL"),
                    updated_at = select_col("updated_at", &format!("'{now_iso}'")),
                    deleted_at = select_col("deleted_at", "NULL"),
                );
                tx.execute_batch(&copy_sql)?;
            }

            tx.execute_batch(
                "DROP TABLE srs_progress;
                 ALTER TABLE srs_progress_migrated RENAME TO srs_progress;",
            )?;
        }
    }

    ensure_missing_columns(
        tx,
        "review_logs",
        &[
            ("user_id", "TEXT NOT NULL DEFAULT 'local_guest'"),
            ("vocab_id", "TEXT NOT NULL DEFAULT ''"),
            ("session_id", "TEXT NOT NULL DEFAULT ''"),
            ("device_id", "TEXT NOT NULL DEFAULT 'legacy-desktop'"),
            ("card_mode", "TEXT NOT NULL DEFAULT 'word'"),
            ("quality", "INTEGER NOT NULL DEFAULT 0"),
            ("hint_level_used", "INTEGER NOT NULL DEFAULT 0"),
            ("response_time_ms", "INTEGER NOT NULL DEFAULT 0"),
            ("is_correct", "INTEGER NOT NULL DEFAULT 0"),
            ("reviewed_at", "TEXT NOT NULL DEFAULT ''"),
        ],
        now_iso,
    )?;

    let settings_cols = get_table_columns(tx, "user_settings")?;
    if !settings_cols.is_empty() {
        let has_user_id_pk = settings_cols
            .iter()
            .any(|(name, pk)| name == "user_id" && *pk > 0);

        if has_user_id_pk {
            ensure_missing_columns(
                tx,
                "user_settings",
                &[
                    ("schedule_times_json", "TEXT NOT NULL DEFAULT '[\"09:30\",\"14:30\",\"20:00\"]'"),
                    ("schedule_days_json", "TEXT NOT NULL DEFAULT '[1,2,3,4,5,6,7]'"),
                    ("words_per_session", "INTEGER NOT NULL DEFAULT 10"),
                    ("new_words_per_day", "INTEGER NOT NULL DEFAULT 15"),
                    ("max_interval_days", "INTEGER NOT NULL DEFAULT 365"),
                    ("strict_mode", "INTEGER NOT NULL DEFAULT 0"),
                    ("ignore_vn_diacritics", "INTEGER NOT NULL DEFAULT 0"),
                    ("auto_play_audio", "INTEGER NOT NULL DEFAULT 1"),
                    ("updated_at", "TEXT NOT NULL DEFAULT ''"),
                ],
                now_iso,
            )?;
        } else {
            let has_col = |target: &str| settings_cols.iter().any(|(n, _)| n == target);
            let select_col = |target: &str, fallback_expr: &str| {
                if has_col(target) {
                    target.to_string()
                } else {
                    fallback_expr.to_string()
                }
            };

            tx.execute_batch(
                "CREATE TABLE user_settings_migrated (
                    user_id TEXT PRIMARY KEY,
                    schedule_times_json TEXT NOT NULL DEFAULT '[\"09:30\",\"14:30\",\"20:00\"]',
                    schedule_days_json TEXT NOT NULL DEFAULT '[1,2,3,4,5,6,7]',
                    words_per_session INTEGER NOT NULL DEFAULT 10,
                    new_words_per_day INTEGER NOT NULL DEFAULT 15,
                    max_interval_days INTEGER NOT NULL DEFAULT 365,
                    strict_mode INTEGER NOT NULL DEFAULT 0,
                    ignore_vn_diacritics INTEGER NOT NULL DEFAULT 0,
                    auto_play_audio INTEGER NOT NULL DEFAULT 1,
                    updated_at TEXT NOT NULL
                );",
            )?;

            let copy_sql = format!(
                "INSERT OR REPLACE INTO user_settings_migrated (
                    user_id, schedule_times_json, schedule_days_json, words_per_session,
                    new_words_per_day, max_interval_days, strict_mode, ignore_vn_diacritics, auto_play_audio, updated_at
                )
                SELECT
                    {user_id},
                    {schedule_times_json},
                    {schedule_days_json},
                    {words_per_session},
                    {new_words_per_day},
                    {max_interval_days},
                    {strict_mode},
                    {ignore_vn_diacritics},
                    {auto_play_audio},
                    {updated_at}
                FROM user_settings",
                user_id = select_col("user_id", "'local_guest'"),
                schedule_times_json = select_col(
                    "schedule_times_json",
                    "'[\"09:30\",\"14:30\",\"20:00\"]'",
                ),
                schedule_days_json = select_col("schedule_days_json", "'[1,2,3,4,5,6,7]'"),
                words_per_session = select_col("words_per_session", "10"),
                new_words_per_day = select_col("new_words_per_day", "15"),
                max_interval_days = select_col("max_interval_days", "365"),
                strict_mode = select_col("strict_mode", "0"),
                ignore_vn_diacritics = select_col("ignore_vn_diacritics", "0"),
                auto_play_audio = select_col("auto_play_audio", "1"),
                updated_at = select_col("updated_at", &format!("'{now_iso}'")),
            );
            tx.execute_batch(&copy_sql)?;
            tx.execute_batch(
                "DROP TABLE user_settings;
                 ALTER TABLE user_settings_migrated RENAME TO user_settings;",
            )?;
        }
    }

    ensure_missing_columns(
        tx,
        "sync_outbox",
        &[
            ("table_name", "TEXT NOT NULL DEFAULT ''"),
            ("record_id", "TEXT NOT NULL DEFAULT ''"),
            ("operation", "TEXT NOT NULL DEFAULT 'upsert'"),
            ("payload_json", "TEXT NOT NULL DEFAULT '{}'"),
            ("created_at", "TEXT NOT NULL DEFAULT ''"),
            ("retry_count", "INTEGER NOT NULL DEFAULT 0"),
            ("last_error", "TEXT"),
        ],
        now_iso,
    )?;

    Ok(())
}

pub(crate) fn initialize_schema_conn(
    conn: &mut Connection,
    statements: &[String],
) -> AppResult<()> {
    let now_iso = Utc::now().to_rfc3339();
    let tx = conn.transaction()?;

    reconcile_legacy_tables(&tx, &now_iso)?;

    for sql in statements {
        tx.execute_batch(sql)?;
    }

    tx.execute(
        "INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (1, ?1)",
        [&now_iso],
    )?;

    tx.execute(
        "INSERT OR IGNORE INTO user_settings (user_id, updated_at) VALUES ('local_guest', ?1)",
        [&now_iso],
    )?;

    let device_id = Uuid::new_v4().to_string();
    tx.execute(
        "INSERT OR IGNORE INTO device_preferences (key, value) VALUES ('device_id', ?1)",
        [&device_id],
    )?;

    tx.commit()?;
    Ok(())
}

#[tauri::command]
pub fn db_initialize_schema(
    db_state: State<'_, DbState>,
    statements: Vec<String>,
) -> AppResult<()> {
    db_state.with_conn_mut(|conn| initialize_schema_conn(conn, &statements))
}

#[tauri::command]
pub fn db_query(
    db_state: State<'_, DbState>,
    sql: String,
    params: Vec<JsonValue>,
) -> AppResult<Vec<Map<String, JsonValue>>> {
    let sql_params = convert_params(&params)?;

    db_state.with_conn(|conn| {
        let mut stmt = conn.prepare(&sql)?;
        let column_names: Vec<String> = stmt
            .column_names()
            .iter()
            .map(|name| (*name).to_string())
            .collect();

        let param_refs: Vec<&dyn ToSql> = sql_params.iter().map(|v| v as &dyn ToSql).collect();
        let rows = stmt.query_map(param_refs.as_slice(), |row| {
            let mut obj = Map::with_capacity(column_names.len());
            for (idx, col_name) in column_names.iter().enumerate() {
                let val = sql_ref_to_json(row.get_ref(idx)?);
                obj.insert(col_name.clone(), val);
            }
            Ok(obj)
        })?;

        Ok(rows.collect::<Result<Vec<_>, _>>()?)
    })
}

#[tauri::command]
pub fn db_execute(
    db_state: State<'_, DbState>,
    sql: String,
    params: Vec<JsonValue>,
) -> AppResult<ExecuteResultDto> {
    let sql_params = convert_params(&params)?;

    db_state.with_conn(|conn| {
        let param_refs: Vec<&dyn ToSql> = sql_params.iter().map(|v| v as &dyn ToSql).collect();
        let rows_affected = conn.execute(&sql, param_refs.as_slice())?;
        let last_insert_row_id = conn.last_insert_rowid();

        Ok(ExecuteResultDto {
            rows_affected,
            last_insert_row_id,
        })
    })
}

#[tauri::command]
pub fn db_execute_batch(
    db_state: State<'_, DbState>,
    statements: Vec<SqlStatementDto>,
) -> AppResult<()> {
    db_state.with_conn_mut(|conn| {
        let tx = conn.transaction()?;

        for item in &statements {
            let sql_params = convert_params(&item.params)?;
            let param_refs: Vec<&dyn ToSql> =
                sql_params.iter().map(|v| v as &dyn ToSql).collect();
            tx.execute(&item.sql, param_refs.as_slice())?;
        }

        tx.commit()?;
        Ok(())
    })
}

#[cfg(test)]
mod tests {
    use super::initialize_schema_conn;
    use rusqlite::Connection;

    #[test]
    fn migrates_legacy_srs_progress_missing_deleted_at() {
        let mut conn = Connection::open_in_memory().expect("open in-memory sqlite");
        conn.execute_batch(
            "CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);
             CREATE TABLE decks (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                name TEXT NOT NULL,
                description TEXT DEFAULT '',
                source TEXT NOT NULL DEFAULT 'user',
                is_active INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                deleted_at TEXT
             );
             CREATE TABLE vocabularies (
                id TEXT PRIMARY KEY,
                deck_id TEXT NOT NULL REFERENCES decks(id),
                user_id TEXT NOT NULL,
                hanzi TEXT NOT NULL,
                traditional TEXT,
                pinyin TEXT NOT NULL,
                meaning_vi TEXT NOT NULL,
                example_cn TEXT,
                example_vi TEXT,
                hsk_level INTEGER,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                deleted_at TEXT
             );
             CREATE TABLE srs_progress (
                vocab_id TEXT PRIMARY KEY REFERENCES vocabularies(id),
                user_id TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'new',
                ease_factor REAL NOT NULL DEFAULT 2.5,
                interval_days REAL NOT NULL DEFAULT 0,
                repetitions INTEGER NOT NULL DEFAULT 0,
                lapses INTEGER NOT NULL DEFAULT 0,
                next_review_at TEXT NOT NULL,
                last_reviewed_at TEXT,
                updated_at TEXT NOT NULL
             );
             CREATE TABLE user_settings (
                user_id TEXT PRIMARY KEY,
                schedule_times_json TEXT NOT NULL DEFAULT '[\"09:30\",\"14:30\",\"20:00\"]',
                schedule_days_json TEXT NOT NULL DEFAULT '[1,2,3,4,5,6,7]',
                words_per_session INTEGER NOT NULL DEFAULT 10,
                new_words_per_day INTEGER NOT NULL DEFAULT 15,
                strict_mode INTEGER NOT NULL DEFAULT 0,
                ignore_vn_diacritics INTEGER NOT NULL DEFAULT 0,
                auto_play_audio INTEGER NOT NULL DEFAULT 1,
                updated_at TEXT NOT NULL
             );
             CREATE TABLE device_preferences (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
             );",
        )
        .expect("create legacy schema");

        let statements = vec![
            "CREATE TABLE IF NOT EXISTS srs_progress (
                vocab_id TEXT PRIMARY KEY REFERENCES vocabularies(id),
                user_id TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'new',
                ease_factor REAL NOT NULL DEFAULT 2.5,
                interval_days REAL NOT NULL DEFAULT 0,
                repetitions INTEGER NOT NULL DEFAULT 0,
                lapses INTEGER NOT NULL DEFAULT 0,
                next_review_at TEXT NOT NULL,
                last_reviewed_at TEXT,
                updated_at TEXT NOT NULL,
                deleted_at TEXT
            );"
            .to_string(),
        ];

        initialize_schema_conn(&mut conn, &statements).expect("reconcile schema");

        conn.execute(
            "INSERT INTO decks (id, user_id, name, created_at, updated_at, deleted_at)
             VALUES ('d1', 'local_guest', 'HSK2', '2026-12-03T00:00:00Z', '2026-12-03T00:00:00Z', NULL)",
            [],
        )
        .expect("insert deck");

        conn.execute(
            "INSERT INTO vocabularies (id, deck_id, user_id, hanzi, pinyin, meaning_vi, created_at, updated_at, deleted_at)
             VALUES ('v1', 'd1', 'local_guest', '学习', 'xuexi', 'học tập', '2026-12-03T00:00:00Z', '2026-12-03T00:00:00Z', NULL)",
            [],
        )
        .expect("insert vocab");

        conn.execute(
            "INSERT INTO srs_progress (
                vocab_id, user_id, status, ease_factor, interval_days,
                repetitions, lapses, next_review_at, last_reviewed_at, updated_at, deleted_at
            ) VALUES ('v1', 'local_guest', 'new', 2.5, 0.0, 0, 0, '2026-12-03T00:00:00Z', NULL, '2026-12-03T00:00:00Z', NULL)",
            [],
        )
        .expect("insert srs_progress with deleted_at");
    }
}
