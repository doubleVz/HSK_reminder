use serde::Serialize;
use std::fmt;

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "code", content = "message")]
pub enum AppError {
    #[serde(rename = "DB_ERROR")]
    DbError(String),
    #[serde(rename = "VALIDATION_ERROR")]
    ValidationError(String),
    #[serde(rename = "AUTH_ERROR")]
    AuthError(String),
    #[serde(rename = "IO_ERROR")]
    IoError(String),
    #[serde(rename = "UNKNOWN")]
    Unknown(String),
}

pub type AppResult<T> = Result<T, AppError>;

impl fmt::Display for AppError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::DbError(msg) => write!(f, "DB_ERROR: {msg}"),
            Self::ValidationError(msg) => write!(f, "VALIDATION_ERROR: {msg}"),
            Self::AuthError(msg) => write!(f, "AUTH_ERROR: {msg}"),
            Self::IoError(msg) => write!(f, "IO_ERROR: {msg}"),
            Self::Unknown(msg) => write!(f, "UNKNOWN: {msg}"),
        }
    }
}

impl std::error::Error for AppError {}

impl From<rusqlite::Error> for AppError {
    fn from(err: rusqlite::Error) -> Self {
        Self::DbError(err.to_string())
    }
}

impl From<std::io::Error> for AppError {
    fn from(err: std::io::Error) -> Self {
        Self::IoError(err.to_string())
    }
}

impl From<tauri::Error> for AppError {
    fn from(err: tauri::Error) -> Self {
        Self::Unknown(err.to_string())
    }
}

impl From<serde_json::Error> for AppError {
    fn from(err: serde_json::Error) -> Self {
        Self::ValidationError(err.to_string())
    }
}
