import {
  buildDeckReviewQueue,
  buildReviewQueue,
  calculateNextSrs,
  computeQuality,
  UNIFIED_SCHEMA_STATEMENTS,
  type SqlRow,
  type SqlStatement,
  type VocabSrsStatus,
} from '@hanzipop/core';
import { desktopStorageAdapter } from '@/shared/adapters/desktopStorageAdapter';
import type {
  DesktopReviewSession,
  ReviewableDeckSummary,
  ReviewCardItem,
  SubmitReviewAnswerInput,
} from '../types/review.types';
import { setSchedulerReviewActive } from './reviewWindowIpc';

interface DevicePrefRow extends SqlRow {
  key: string;
  value: string;
}

interface SettingsRow extends SqlRow {
  words_per_session: number;
  new_words_per_day: number;
  strict_mode: number;
  ignore_vn_diacritics: number;
  auto_play_audio: number;
}

interface CandidateRow extends SqlRow {
  vocab_id: string;
  deck_name: string;
  hanzi: string;
  traditional: string | null;
  pinyin: string;
  meaning_vi: string;
  example_cn: string | null;
  example_vi: string | null;
  hsk_level: number | null;
  status: string;
  next_review_at: string;
}

interface SrsCurrentRow extends SqlRow {
  ease_factor: number;
  interval_days: number;
  repetitions: number;
  lapses: number;
}

interface CountRow extends SqlRow {
  total: number;
}

interface DeckMetaRow extends SqlRow {
  id: string;
  name: string;
}

interface ReviewableDeckRow extends SqlRow {
  id: string;
  name: string;
  description: string;
  is_active: number;
  vocab_count: number;
  due_count: number | null;
}

function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function getStartOfLocalDayUtcIso(): string {
  const now = new Date();
  const midnightLocal = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    0,
    0,
    0,
    0,
  );
  return midnightLocal.toISOString();
}

interface ReviewRuntimeContext {
  userId: string;
  deviceId: string;
  wordsPerSession: number;
  newWordsPerDay: number;
  strictMode: boolean;
  ignoreVnDiacritics: boolean;
  autoPlayAudio: boolean;
}

async function loadReviewRuntimeContext(): Promise<ReviewRuntimeContext> {
  await desktopStorageAdapter.initializeSchema(UNIFIED_SCHEMA_STATEMENTS);

  const prefRows = await desktopStorageAdapter.query<DevicePrefRow>(
    "SELECT key, value FROM device_preferences WHERE key IN ('active_user_id', 'device_id')",
  );
  const prefMap = new Map(prefRows.map((r) => [r.key, r.value]));
  const userId = prefMap.get('active_user_id')?.trim() || 'local_guest';
  const deviceId = prefMap.get('device_id')?.trim() || 'desktop-windows';

  const settingsRows = await desktopStorageAdapter.query<SettingsRow>(
    `SELECT words_per_session, new_words_per_day, strict_mode, ignore_vn_diacritics, auto_play_audio
     FROM user_settings
     WHERE user_id = ?`,
    [userId],
  );
  const settings = settingsRows[0];

  return {
    userId,
    deviceId,
    wordsPerSession: settings ? Number(settings.words_per_session) : 10,
    newWordsPerDay: settings ? Number(settings.new_words_per_day) : 15,
    strictMode: settings ? Number(settings.strict_mode) !== 0 : false,
    ignoreVnDiacritics: settings ? Number(settings.ignore_vn_diacritics) !== 0 : false,
    autoPlayAudio: settings ? Number(settings.auto_play_audio) !== 0 : true,
  };
}

function mapCandidateRows(rows: readonly CandidateRow[]): Array<
  ReviewCardItem & {
    status: VocabSrsStatus;
    nextReviewAt: string;
  }
> {
  return rows.map((row) => {
    const status = (row.status || 'new') as VocabSrsStatus;
    return {
      vocabId: row.vocab_id,
      deckName: row.deck_name,
      hanzi: row.hanzi,
      traditional: row.traditional,
      pinyin: row.pinyin,
      meaningVi: row.meaning_vi,
      exampleCn: row.example_cn,
      exampleVi: row.example_vi,
      hskLevel: row.hsk_level !== null ? Number(row.hsk_level) : null,
      currentStatus: status,
      status,
      nextReviewAt: row.next_review_at || new Date(0).toISOString(),
    };
  });
}

function toReviewCards(
  selected: readonly (ReviewCardItem & { status: VocabSrsStatus })[],
): ReviewCardItem[] {
  return selected.map((row) => ({
    vocabId: row.vocabId,
    deckName: row.deckName,
    hanzi: row.hanzi,
    traditional: row.traditional,
    pinyin: row.pinyin,
    meaningVi: row.meaningVi,
    exampleCn: row.exampleCn,
    exampleVi: row.exampleVi,
    hskLevel: row.hskLevel,
    currentStatus: row.status,
  }));
}

export async function listReviewableDecks(): Promise<ReviewableDeckSummary[]> {
  const { userId } = await loadReviewRuntimeContext();
  const nowIso = new Date().toISOString();

  const rows = await desktopStorageAdapter.query<ReviewableDeckRow>(
    `SELECT d.id, d.name, COALESCE(d.description, '') AS description,
            d.is_active,
            COUNT(v.id) AS vocab_count,
            SUM(
              CASE
                WHEN v.id IS NOT NULL AND (s.status = 'new' OR s.next_review_at <= ?)
                THEN 1 ELSE 0
              END
            ) AS due_count
     FROM decks d
     LEFT JOIN vocabularies v ON v.deck_id = d.id AND v.deleted_at IS NULL
     LEFT JOIN srs_progress s ON s.vocab_id = v.id AND s.deleted_at IS NULL
     WHERE d.user_id = ? AND d.deleted_at IS NULL
     GROUP BY d.id
     ORDER BY d.created_at DESC`,
    [nowIso, userId],
  );

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    isActive: Number(row.is_active) !== 0,
    vocabCount: Number(row.vocab_count),
    dueCount: Number(row.due_count ?? 0),
  }));
}

export async function startDesktopReviewSession(options?: {
  deckId?: string;
}): Promise<DesktopReviewSession> {
  const ctx = await loadReviewRuntimeContext();
  const requestedDeckId = options?.deckId?.trim();

  if (requestedDeckId) {
    const deckRows = await desktopStorageAdapter.query<DeckMetaRow>(
      `SELECT id, name FROM decks
       WHERE id = ? AND user_id = ? AND deleted_at IS NULL`,
      [requestedDeckId, ctx.userId],
    );
    const targetDeck = deckRows[0];
    if (!targetDeck) {
      throw new Error('Không tìm thấy bộ từ vựng đã chọn để ôn tập.');
    }

    const candidateRows = await desktopStorageAdapter.query<CandidateRow>(
      `SELECT v.id AS vocab_id, d.name AS deck_name, v.hanzi, v.traditional, v.pinyin,
              v.meaning_vi, v.example_cn, v.example_vi, v.hsk_level,
              COALESCE(s.status, 'new') AS status,
              COALESCE(s.next_review_at, v.created_at) AS next_review_at
       FROM vocabularies v
       INNER JOIN decks d ON d.id = v.deck_id
       LEFT JOIN srs_progress s ON s.vocab_id = v.id
       WHERE v.deck_id = ?
         AND v.user_id = ?
         AND d.deleted_at IS NULL
         AND v.deleted_at IS NULL
         AND (s.vocab_id IS NULL OR s.deleted_at IS NULL)`,
      [requestedDeckId, ctx.userId],
    );

    const cards = toReviewCards(buildDeckReviewQueue(mapCandidateRows(candidateRows)));
    await setSchedulerReviewActive(cards.length > 0);

    return {
      sessionId: createUuid(),
      userId: ctx.userId,
      deviceId: ctx.deviceId,
      mode: 'deck_all',
      deckId: targetDeck.id,
      deckName: targetDeck.name,
      cards,
      strictMode: ctx.strictMode,
      autoPlayAudio: ctx.autoPlayAudio,
      ignoreVnDiacritics: ctx.ignoreVnDiacritics,
    };
  }

  const todayStartIso = getStartOfLocalDayUtcIso();
  const learnedTodayRows = await desktopStorageAdapter.query<CountRow>(
    `SELECT COUNT(DISTINCT r1.vocab_id) AS total
     FROM review_logs r1
     WHERE r1.user_id = ?
       AND r1.reviewed_at >= ?
       AND NOT EXISTS (
         SELECT 1 FROM review_logs r2
         WHERE r2.vocab_id = r1.vocab_id
           AND r2.user_id = r1.user_id
           AND r2.reviewed_at < ?
       )`,
    [ctx.userId, todayStartIso, todayStartIso],
  );
  const newLearnedToday = Number(learnedTodayRows[0]?.total ?? 0);
  const remainingNewWordsToday = Math.max(0, ctx.newWordsPerDay - newLearnedToday);

  const candidateRows = await desktopStorageAdapter.query<CandidateRow>(
    `SELECT v.id AS vocab_id, d.name AS deck_name, v.hanzi, v.traditional, v.pinyin,
            v.meaning_vi, v.example_cn, v.example_vi, v.hsk_level,
            s.status, s.next_review_at
     FROM srs_progress s
     INNER JOIN vocabularies v ON v.id = s.vocab_id
     INNER JOIN decks d ON d.id = v.deck_id
     WHERE s.user_id = ?
       AND d.is_active = 1
       AND d.deleted_at IS NULL
       AND v.deleted_at IS NULL
       AND s.deleted_at IS NULL`,
    [ctx.userId],
  );

  const selected = buildReviewQueue(mapCandidateRows(candidateRows), {
    wordsPerSession: ctx.wordsPerSession,
    remainingNewWordsToday,
    nowIso: new Date().toISOString(),
  });
  const cards = toReviewCards(selected);

  await setSchedulerReviewActive(cards.length > 0);

  return {
    sessionId: createUuid(),
    userId: ctx.userId,
    deviceId: ctx.deviceId,
    mode: 'scheduled',
    cards,
    strictMode: ctx.strictMode,
    autoPlayAudio: ctx.autoPlayAudio,
    ignoreVnDiacritics: ctx.ignoreVnDiacritics,
  };
}

export async function submitDesktopReviewAnswer(
  input: SubmitReviewAnswerInput,
): Promise<void> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const quality = computeQuality(
    input.isCorrect,
    input.hintLevelUsed,
    input.responseTimeMs,
  );
  const logId = createUuid();

  const logPayload = {
    id: logId,
    user_id: input.userId,
    vocab_id: input.vocabId,
    session_id: input.sessionId,
    device_id: input.deviceId,
    quality,
    hint_level_used: input.hintLevelUsed,
    response_time_ms: Math.max(0, Math.round(input.responseTimeMs)),
    is_correct: input.isCorrect ? 1 : 0,
    reviewed_at: nowIso,
  };

  const statements: SqlStatement[] = [
    {
      sql: `INSERT INTO review_logs (
              id, user_id, vocab_id, session_id, device_id,
              quality, hint_level_used, response_time_ms, is_correct, reviewed_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        logPayload.id,
        logPayload.user_id,
        logPayload.vocab_id,
        logPayload.session_id,
        logPayload.device_id,
        logPayload.quality,
        logPayload.hint_level_used,
        logPayload.response_time_ms,
        logPayload.is_correct,
        logPayload.reviewed_at,
      ],
    },
    {
      sql: `INSERT INTO sync_outbox (
              table_name, record_id, operation, payload_json, created_at
            ) VALUES (?, ?, ?, ?, ?)`,
      params: [
        'review_logs',
        logId,
        'upsert',
        JSON.stringify(logPayload),
        nowIso,
      ],
    },
  ];

  if (!input.isRetryInSession) {
    const srsRows = await desktopStorageAdapter.query<SrsCurrentRow>(
      `SELECT ease_factor, interval_days, repetitions, lapses
       FROM srs_progress
       WHERE vocab_id = ? AND user_id = ? AND deleted_at IS NULL`,
      [input.vocabId, input.userId],
    );

    const current = srsRows[0];
    if (current) {
      const update = calculateNextSrs(
        {
          easeFactor: Number(current.ease_factor),
          intervalDays: Number(current.interval_days),
          repetitions: Number(current.repetitions),
          lapses: Number(current.lapses),
        },
        quality,
        nowMs,
      );

      const srsPayload = {
        vocab_id: input.vocabId,
        user_id: input.userId,
        status: update.status,
        ease_factor: update.easeFactor,
        interval_days: update.intervalDays,
        repetitions: update.repetitions,
        lapses: update.lapses,
        next_review_at: update.nextReviewAt,
        last_reviewed_at: nowIso,
        updated_at: nowIso,
        deleted_at: null,
      };

      statements.push(
        {
          sql: `UPDATE srs_progress
                SET status = ?, ease_factor = ?, interval_days = ?,
                    repetitions = ?, lapses = ?, next_review_at = ?,
                    last_reviewed_at = ?, updated_at = ?
                WHERE vocab_id = ? AND user_id = ?`,
          params: [
            srsPayload.status,
            srsPayload.ease_factor,
            srsPayload.interval_days,
            srsPayload.repetitions,
            srsPayload.lapses,
            srsPayload.next_review_at,
            srsPayload.last_reviewed_at,
            srsPayload.updated_at,
            input.vocabId,
            input.userId,
          ],
        },
        {
          sql: `INSERT INTO sync_outbox (
                  table_name, record_id, operation, payload_json, created_at
                ) VALUES (?, ?, ?, ?, ?)`,
          params: [
            'srs_progress',
            input.vocabId,
            'upsert',
            JSON.stringify(srsPayload),
            nowIso,
          ],
        },
      );
    }
  }

  await desktopStorageAdapter.executeBatch(statements);
}
