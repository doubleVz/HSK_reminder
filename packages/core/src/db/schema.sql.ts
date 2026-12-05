/**
 * Unified SQLite schema (v1) shared across Windows (rusqlite) and future Mobile (expo-sqlite).
 */

export const SCHEMA_VERSION = 1;

export const UNIFIED_SCHEMA_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS decks (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    source TEXT NOT NULL DEFAULT 'user',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );`,

  `CREATE TABLE IF NOT EXISTS vocabularies (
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
    image_data TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );`,
  `CREATE INDEX IF NOT EXISTS idx_vocab_deck ON vocabularies(deck_id);`,
  `CREATE INDEX IF NOT EXISTS idx_vocab_user_hanzi ON vocabularies(user_id, hanzi);`,

  `CREATE TABLE IF NOT EXISTS srs_progress (
    vocab_id TEXT PRIMARY KEY REFERENCES vocabularies(id),
    user_id TEXT NOT NULL,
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
  );`,
  `CREATE INDEX IF NOT EXISTS idx_srs_due ON srs_progress(user_id, next_review_at);`,
  `CREATE INDEX IF NOT EXISTS idx_srs_image_due ON srs_progress(user_id, image_next_review_at);`,

  `CREATE TABLE IF NOT EXISTS review_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    vocab_id TEXT NOT NULL REFERENCES vocabularies(id),
    session_id TEXT NOT NULL,
    device_id TEXT NOT NULL,
    card_mode TEXT NOT NULL DEFAULT 'word',
    quality INTEGER NOT NULL,
    hint_level_used INTEGER NOT NULL DEFAULT 0,
    response_time_ms INTEGER NOT NULL,
    is_correct INTEGER NOT NULL,
    reviewed_at TEXT NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS idx_logs_date ON review_logs(user_id, reviewed_at);`,

  `CREATE TABLE IF NOT EXISTS user_settings (
    user_id TEXT PRIMARY KEY,
    schedule_times_json TEXT NOT NULL DEFAULT '["09:30","14:30","20:00"]',
    schedule_days_json TEXT NOT NULL DEFAULT '[1,2,3,4,5,6,7]',
    words_per_session INTEGER NOT NULL DEFAULT 10,
    new_words_per_day INTEGER NOT NULL DEFAULT 15,
    max_interval_days INTEGER NOT NULL DEFAULT 365,
    strict_mode INTEGER NOT NULL DEFAULT 0,
    ignore_vn_diacritics INTEGER NOT NULL DEFAULT 0,
    auto_play_audio INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS device_preferences (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS sync_outbox (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    table_name TEXT NOT NULL,
    record_id TEXT NOT NULL,
    operation TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    retry_count INTEGER NOT NULL DEFAULT 0,
    last_error TEXT
  );`,
  `CREATE INDEX IF NOT EXISTS idx_outbox_created ON sync_outbox(created_at);`,
];
