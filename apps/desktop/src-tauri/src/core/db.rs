use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use rusqlite::Connection;
use serde::Serialize;
use tauri::{AppHandle, Manager, State};

use super::error::{AppError, AppResult};

pub struct DbState(pub Mutex<Connection>);

pub struct DbPathState(pub PathBuf);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DbHealthDto {
    pub db_path: String,
    pub schema_version: i64,
    pub deck_count: i64,
    pub vocab_count: i64,
}

impl DbState {
    pub fn with_conn<F, T>(&self, f: F) -> AppResult<T>
    where
        F: FnOnce(&Connection) -> AppResult<T>,
    {
        let guard = self
            .0
            .lock()
            .map_err(|err| AppError::DbError(format!("Lỗi khóa kết nối SQLite: {err}")))?;
        f(&guard)
    }

    pub fn with_conn_mut<F, T>(&self, f: F) -> AppResult<T>
    where
        F: FnOnce(&mut Connection) -> AppResult<T>,
    {
        let mut guard = self
            .0
            .lock()
            .map_err(|err| AppError::DbError(format!("Lỗi khóa kết nối SQLite: {err}")))?;
        f(&mut guard)
    }
}

pub fn init_database(app: &AppHandle) -> AppResult<(DbState, DbPathState)> {
    let app_data_dir = app.path().app_data_dir()?;
    fs::create_dir_all(&app_data_dir)?;

    let db_path = app_data_dir.join("hanzipop.db");
    let conn = Connection::open(&db_path)?;

    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA foreign_keys = ON;",
    )?;

    Ok((DbState(Mutex::new(conn)), DbPathState(db_path)))
}

#[tauri::command]
pub fn db_get_health(
    db_state: State<'_, DbState>,
    db_path: State<'_, DbPathState>,
) -> AppResult<DbHealthDto> {
    db_state.with_conn(|conn| {
        let has_migrations: bool = conn
            .query_row(
                "SELECT COUNT(*) > 0 FROM sqlite_master WHERE type='table' AND name='schema_migrations'",
                [],
                |row| row.get(0),
            )
            .unwrap_or(false);

        if !has_migrations {
            return Ok(DbHealthDto {
                db_path: db_path.0.to_string_lossy().to_string(),
                schema_version: 0,
                deck_count: 0,
                vocab_count: 0,
            });
        }

        let schema_version: i64 = conn.query_row(
            "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
            [],
            |row| row.get(0),
        )?;
        let deck_count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM decks WHERE deleted_at IS NULL",
                [],
                |row| row.get(0),
            )
            .unwrap_or(0);
        let vocab_count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM vocabularies WHERE deleted_at IS NULL",
                [],
                |row| row.get(0),
            )
            .unwrap_or(0);

        Ok(DbHealthDto {
            db_path: db_path.0.to_string_lossy().to_string(),
            schema_version,
            deck_count,
            vocab_count,
        })
    })
}
