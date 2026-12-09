import {
  applyMaxIntervalCapToTrack,
  DEFAULT_MAX_INTERVAL_DAYS,
  UNIFIED_SCHEMA_STATEMENTS,
  type SqlRow,
  type SqlStatement,
  type VocabSrsStatus,
} from '@hanzipop/core';
import { desktopStorageAdapter } from '@/shared/adapters/desktopStorageAdapter';
import { invokeCommand } from '@/shared/lib/tauri';
import type { ThemeMode } from '@/shared/types/common.types';
import type {
  CombinedDesktopSettings,
  ExportBackupData,
  SaveCombinedSettingsPayload,
  SaveCombinedSettingsResult,
} from '../types/settings.types';

interface PrefRow extends SqlRow {
  key: string;
  value: string;
}

interface UserSettingsRow extends SqlRow {
  schedule_times_json: string;
  schedule_days_json: string;
  words_per_session: number;
  new_words_per_day: number;
  max_interval_days: number | null;
  strict_mode: number;
  ignore_vn_diacritics: number;
  auto_play_audio: number;
  updated_at: string;
}

interface ExistingSrsProgressRow extends SqlRow {
  vocab_id: string;
  user_id: string;
  status: string;
  ease_factor: number;
  interval_days: number;
  repetitions: number;
  lapses: number;
  next_review_at: string;
  last_reviewed_at: string | null;
  image_status: string | null;
  image_ease_factor: number | null;
  image_interval_days: number | null;
  image_repetitions: number | null;
  image_lapses: number | null;
  image_next_review_at: string | null;
  image_last_reviewed_at: string | null;
  updated_at: string;
  deleted_at: string | null;
}

export const DEFAULT_COMBINED_SETTINGS: CombinedDesktopSettings = {
  scheduleTimes: ['09:30', '14:30', '20:00'],
  scheduleDays: [1, 2, 3, 4, 5, 6, 7],
  wordsPerSession: 10,
  newWordsPerDay: 15,
  maxIntervalDays: DEFAULT_MAX_INTERVAL_DAYS,
  strictMode: false,
  ignoreVnDiacritics: false,
  autoPlayAudio: true,
  autostartWindows: true,
  alwaysOnTop: true,
  theme: 'system',
  toggleWindowShortcut: 'Ctrl+Shift+H',
  updatedAt: new Date().toISOString(),
};

function isValidHHMM(value: string): boolean {
  const parts = value.split(':');
  if (parts.length !== 2 || parts[0].length !== 2 || parts[1].length !== 2) {
    return false;
  }
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  return Number.isInteger(h) && Number.isInteger(m) && h >= 0 && h < 24 && m >= 0 && m < 60;
}

function parseJsonArray<T>(raw: string, fallback: T[]): T[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

export async function loadCombinedSettings(): Promise<CombinedDesktopSettings> {
  await desktopStorageAdapter.initializeSchema(UNIFIED_SCHEMA_STATEMENTS);

  const prefRows = await desktopStorageAdapter.query<PrefRow>(
    "SELECT key, value FROM device_preferences WHERE key IN ('active_user_id', 'autostart_windows', 'always_on_top', 'theme', 'toggle_window_shortcut')",
  );
  const prefMap = new Map(prefRows.map((r) => [r.key, r.value]));
  const userId = prefMap.get('active_user_id')?.trim() || 'local_guest';

  const autostartRaw = prefMap.get('autostart_windows');
  const alwaysOnTopRaw = prefMap.get('always_on_top');
  const themeRaw = prefMap.get('theme');
  const shortcutRaw = prefMap.get('toggle_window_shortcut');

  const autostartWindows = autostartRaw ? autostartRaw !== '0' && autostartRaw !== 'false' : true;
  const alwaysOnTop = alwaysOnTopRaw ? alwaysOnTopRaw !== '0' && alwaysOnTopRaw !== 'false' : true;
  const theme: ThemeMode =
    themeRaw === 'light' || themeRaw === 'dark' || themeRaw === 'system'
      ? themeRaw
      : 'system';
  const toggleWindowShortcut =
    shortcutRaw !== undefined ? shortcutRaw : DEFAULT_COMBINED_SETTINGS.toggleWindowShortcut;

  const rows = await desktopStorageAdapter.query<UserSettingsRow>(
    `SELECT schedule_times_json, schedule_days_json, words_per_session,
            new_words_per_day, max_interval_days, strict_mode, ignore_vn_diacritics,
            auto_play_audio, updated_at
     FROM user_settings WHERE user_id = ?`,
    [userId],
  );
  const row = rows[0];

  if (!row) {
    return {
      ...DEFAULT_COMBINED_SETTINGS,
      autostartWindows,
      alwaysOnTop,
      theme,
      toggleWindowShortcut,
    };
  }

  return {
    scheduleTimes: parseJsonArray<string>(
      row.schedule_times_json,
      DEFAULT_COMBINED_SETTINGS.scheduleTimes,
    ),
    scheduleDays: parseJsonArray<number>(
      row.schedule_days_json,
      DEFAULT_COMBINED_SETTINGS.scheduleDays,
    ),
    wordsPerSession: Number(row.words_per_session),
    newWordsPerDay: Number(row.new_words_per_day),
    maxIntervalDays:
      row.max_interval_days !== null && row.max_interval_days !== undefined
        ? Math.max(0, Number(row.max_interval_days))
        : DEFAULT_MAX_INTERVAL_DAYS,
    strictMode: Number(row.strict_mode) !== 0,
    ignoreVnDiacritics: Number(row.ignore_vn_diacritics) !== 0,
    autoPlayAudio: Number(row.auto_play_audio) !== 0,
    autostartWindows,
    alwaysOnTop,
    theme,
    toggleWindowShortcut,
    updatedAt: row.updated_at,
  };
}

export async function saveCombinedSettings(
  payload: SaveCombinedSettingsPayload,
): Promise<SaveCombinedSettingsResult> {
  await desktopStorageAdapter.initializeSchema(UNIFIED_SCHEMA_STATEMENTS);

  const prefRows = await desktopStorageAdapter.query<PrefRow>(
    "SELECT key, value FROM device_preferences WHERE key = 'active_user_id'",
  );
  const userId = prefRows[0]?.value?.trim() || 'local_guest';
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const cleanTimes = Array.from(
    new Set(payload.scheduleTimes.map((t) => t.trim()).filter(isValidHHMM)),
  ).sort();
  const cleanDays = Array.from(
    new Set(payload.scheduleDays.filter((d) => Number.isInteger(d) && d >= 1 && d <= 7)),
  ).sort((a, b) => a - b);

  const wordsPerSession = Math.min(30, Math.max(3, Math.round(payload.wordsPerSession)));
  const newWordsPerDay = Math.min(500, Math.max(0, Math.round(payload.newWordsPerDay)));
  const maxIntervalDays = Math.min(
    3650,
    Math.max(0, Math.round(Number(payload.maxIntervalDays) || 0)),
  );
  const timesJson = JSON.stringify(cleanTimes);
  const daysJson = JSON.stringify(cleanDays);

  const syncedSettingsPayload = {
    user_id: userId,
    schedule_times_json: timesJson,
    schedule_days_json: daysJson,
    words_per_session: wordsPerSession,
    new_words_per_day: newWordsPerDay,
    max_interval_days: maxIntervalDays,
    strict_mode: payload.strictMode ? 1 : 0,
    ignore_vn_diacritics: payload.ignoreVnDiacritics ? 1 : 0,
    auto_play_audio: payload.autoPlayAudio ? 1 : 0,
    updated_at: nowIso,
  };

  // Synced user_settings + sync_outbox AND local-only device_preferences in 1 transaction
  const statements: SqlStatement[] = [
    {
      sql: `INSERT INTO user_settings (
              user_id, schedule_times_json, schedule_days_json, words_per_session,
              new_words_per_day, max_interval_days, strict_mode, ignore_vn_diacritics,
              auto_play_audio, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
              schedule_times_json = excluded.schedule_times_json,
              schedule_days_json = excluded.schedule_days_json,
              words_per_session = excluded.words_per_session,
              new_words_per_day = excluded.new_words_per_day,
              max_interval_days = excluded.max_interval_days,
              strict_mode = excluded.strict_mode,
              ignore_vn_diacritics = excluded.ignore_vn_diacritics,
              auto_play_audio = excluded.auto_play_audio,
              updated_at = excluded.updated_at`,
      params: [
        syncedSettingsPayload.user_id,
        syncedSettingsPayload.schedule_times_json,
        syncedSettingsPayload.schedule_days_json,
        syncedSettingsPayload.words_per_session,
        syncedSettingsPayload.new_words_per_day,
        syncedSettingsPayload.max_interval_days,
        syncedSettingsPayload.strict_mode,
        syncedSettingsPayload.ignore_vn_diacritics,
        syncedSettingsPayload.auto_play_audio,
        syncedSettingsPayload.updated_at,
      ],
    },
    {
      sql: `INSERT INTO sync_outbox (
              table_name, record_id, operation, payload_json, created_at
            ) VALUES ('user_settings', ?, 'upsert', ?, ?)`,
      params: [userId, JSON.stringify(syncedSettingsPayload), nowIso],
    },
    {
      sql: `INSERT INTO device_preferences (key, value) VALUES ('autostart_windows', ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      params: [payload.autostartWindows ? '1' : '0'],
    },
    {
      sql: `INSERT INTO device_preferences (key, value) VALUES ('always_on_top', ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      params: [payload.alwaysOnTop ? '1' : '0'],
    },
    {
      sql: `INSERT INTO device_preferences (key, value) VALUES ('theme', ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      params: [payload.theme],
    },
    {
      sql: `INSERT INTO device_preferences (key, value) VALUES ('toggle_window_shortcut', ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      params: [payload.toggleWindowShortcut.trim()],
    },
  ];

  let adjustedSrsCount = 0;

  if (maxIntervalDays > 0 && payload.applyCeilingToExisting !== false) {
    const srsRows = await desktopStorageAdapter.query<ExistingSrsProgressRow>(
      `SELECT vocab_id, user_id, status, ease_factor, interval_days,
              repetitions, lapses, next_review_at, last_reviewed_at,
              image_status, image_ease_factor, image_interval_days,
              image_repetitions, image_lapses, image_next_review_at, image_last_reviewed_at,
              updated_at, deleted_at
       FROM srs_progress
       WHERE user_id = ? AND deleted_at IS NULL`,
      [userId],
    );

    for (const srs of srsRows) {
      const wordCap = applyMaxIntervalCapToTrack({
        status: srs.status as VocabSrsStatus,
        intervalDays: Number(srs.interval_days),
        lastReviewedAt: srs.last_reviewed_at,
        nextReviewAt: srs.next_review_at,
        updatedAt: srs.updated_at,
        maxIntervalDays,
        nowMs,
      });

      const imageStatus = (srs.image_status ?? 'new') as VocabSrsStatus;
      const imageCap = applyMaxIntervalCapToTrack({
        status: imageStatus,
        intervalDays: Number(srs.image_interval_days ?? 0),
        lastReviewedAt: srs.image_last_reviewed_at,
        nextReviewAt: srs.image_next_review_at ?? srs.next_review_at,
        updatedAt: srs.updated_at,
        maxIntervalDays,
        nowMs,
      });

      if (!wordCap && !imageCap) {
        continue;
      }

      adjustedSrsCount += 1;
      const nextWordInterval = wordCap ? wordCap.intervalDays : Number(srs.interval_days);
      const nextWordReviewAt = wordCap ? wordCap.nextReviewAt : srs.next_review_at;
      const nextImgInterval = imageCap
        ? imageCap.intervalDays
        : Number(srs.image_interval_days ?? 0);
      const nextImgReviewAt = imageCap
        ? imageCap.nextReviewAt
        : (srs.image_next_review_at ?? srs.next_review_at);

      const updatedPayload = {
        vocab_id: srs.vocab_id,
        user_id: srs.user_id,
        status: srs.status,
        ease_factor: Number(srs.ease_factor),
        interval_days: nextWordInterval,
        repetitions: Number(srs.repetitions),
        lapses: Number(srs.lapses),
        next_review_at: nextWordReviewAt,
        last_reviewed_at: srs.last_reviewed_at,
        image_status: imageStatus,
        image_ease_factor: Number(srs.image_ease_factor ?? 2.5),
        image_interval_days: nextImgInterval,
        image_repetitions: Number(srs.image_repetitions ?? 0),
        image_lapses: Number(srs.image_lapses ?? 0),
        image_next_review_at: nextImgReviewAt,
        image_last_reviewed_at: srs.image_last_reviewed_at,
        updated_at: nowIso,
        deleted_at: null,
      };

      statements.push(
        {
          sql: `UPDATE srs_progress
                SET interval_days = ?, next_review_at = ?,
                    image_interval_days = ?, image_next_review_at = ?,
                    updated_at = ?
                WHERE vocab_id = ? AND user_id = ?`,
          params: [
            nextWordInterval,
            nextWordReviewAt,
            nextImgInterval,
            nextImgReviewAt,
            nowIso,
            srs.vocab_id,
            userId,
          ],
        },
        {
          sql: `INSERT INTO sync_outbox (
                  table_name, record_id, operation, payload_json, created_at
                ) VALUES ('srs_progress', ?, 'upsert', ?, ?)`,
          params: [srs.vocab_id, JSON.stringify(updatedPayload), nowIso],
        },
      );
    }
  }

  const cleanShortcut = payload.toggleWindowShortcut.trim();
  await invokeCommand<void>('settings_apply_global_shortcut', {
    shortcut: cleanShortcut,
  });

  await desktopStorageAdapter.executeBatch(statements);
  await invokeCommand<void>('settings_apply_autostart', {
    enabled: payload.autostartWindows,
  });

  return {
    scheduleTimes: cleanTimes,
    scheduleDays: cleanDays,
    wordsPerSession,
    newWordsPerDay,
    maxIntervalDays,
    strictMode: payload.strictMode,
    ignoreVnDiacritics: payload.ignoreVnDiacritics,
    autoPlayAudio: payload.autoPlayAudio,
    autostartWindows: payload.autostartWindows,
    alwaysOnTop: payload.alwaysOnTop,
    theme: payload.theme,
    toggleWindowShortcut: cleanShortcut,
    updatedAt: nowIso,
    adjustedSrsCount,
  };
}

export async function exportLocalBackup(): Promise<ExportBackupData> {
  const settings = await loadCombinedSettings();
  const prefRows = await desktopStorageAdapter.query<PrefRow>(
    "SELECT value FROM device_preferences WHERE key = 'active_user_id'",
  );
  const userId = prefRows[0]?.value?.trim() || 'local_guest';

  const vocabularies = await desktopStorageAdapter.query(
    `SELECT d.name AS deckName, v.hanzi, v.traditional, v.pinyin,
            v.meaning_vi AS meaningVi, v.example_cn AS exampleCn, v.example_vi AS exampleVi,
            v.hsk_level AS hskLevel, COALESCE(s.status, 'new') AS status,
            COALESCE(s.ease_factor, 2.5) AS easeFactor,
            COALESCE(s.interval_days, 0) AS intervalDays,
            COALESCE(s.repetitions, 0) AS repetitions,
            COALESCE(s.lapses, 0) AS lapses,
            COALESCE(s.next_review_at, '') AS nextReviewAt
     FROM vocabularies v
     INNER JOIN decks d ON d.id = v.deck_id
     LEFT JOIN srs_progress s ON s.vocab_id = v.id AND s.deleted_at IS NULL
     WHERE v.user_id = ? AND v.deleted_at IS NULL AND d.deleted_at IS NULL
     ORDER BY d.name ASC, v.hanzi ASC`,
    [userId],
  );

  return {
    exportedAt: new Date().toISOString(),
    userId,
    settings,
    vocabularies,
  };
}

export async function triggerTestPopup(): Promise<void> {
  return invokeCommand<void>('scheduler_trigger_now');
}
