import {
  buildDeckReviewQueue,
  buildReviewQueue,
  calculateNextSrs,
  computeQuality,
  DEFAULT_MAX_INTERVAL_DAYS,
  UNIFIED_SCHEMA_STATEMENTS,
  type ReviewCardMode,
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
  max_interval_days: number | null;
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
  image_data: string | null;
  status: string;
  next_review_at: string;
  image_status: string | null;
  image_next_review_at: string | null;
}

interface SrsCurrentRow extends SqlRow {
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
  maxIntervalDays: number;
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
    `SELECT words_per_session, new_words_per_day, max_interval_days,
            strict_mode, ignore_vn_diacritics, auto_play_audio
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
    maxIntervalDays:
      settings?.max_interval_days !== null && settings?.max_interval_days !== undefined
        ? Math.max(0, Number(settings.max_interval_days))
        : DEFAULT_MAX_INTERVAL_DAYS,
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
  const expanded: Array<
    ReviewCardItem & {
      status: VocabSrsStatus;
      nextReviewAt: string;
    }
  > = [];

  for (const row of rows) {
    const wordStatus = (row.status || 'new') as VocabSrsStatus;
    const imageData = row.image_data?.trim() || null;

    // Parallel schedule #1: Standard Chinese Word -> Meaning prompt
    expanded.push({
      vocabId: row.vocab_id,
      cardMode: 'word',
      deckName: row.deck_name,
      hanzi: row.hanzi,
      traditional: row.traditional,
      pinyin: row.pinyin,
      meaningVi: row.meaning_vi,
      exampleCn: row.example_cn,
      exampleVi: row.example_vi,
      hskLevel: row.hsk_level !== null ? Number(row.hsk_level) : null,
      imageData,
      currentStatus: wordStatus,
      status: wordStatus,
      nextReviewAt: row.next_review_at || new Date(0).toISOString(),
    });

    // Parallel schedule #2: Visual Image prompt (optional, only for words that have an image)
    if (imageData) {
      const imageStatus = (row.image_status || 'new') as VocabSrsStatus;
      expanded.push({
        vocabId: row.vocab_id,
        cardMode: 'image',
        deckName: row.deck_name,
        hanzi: row.hanzi,
        traditional: row.traditional,
        pinyin: row.pinyin,
        meaningVi: row.meaning_vi,
        exampleCn: row.example_cn,
        exampleVi: row.example_vi,
        hskLevel: row.hsk_level !== null ? Number(row.hsk_level) : null,
        imageData,
        currentStatus: imageStatus,
        status: imageStatus,
        nextReviewAt:
          row.image_next_review_at || row.next_review_at || new Date(0).toISOString(),
      });
    }
  }

  return expanded;
}

function toReviewCards(
  selected: readonly (ReviewCardItem & { status: VocabSrsStatus })[],
): ReviewCardItem[] {
  return selected.map((row) => ({
    vocabId: row.vocabId,
    cardMode: row.cardMode,
    deckName: row.deckName,
    hanzi: row.hanzi,
    traditional: row.traditional,
    pinyin: row.pinyin,
    meaningVi: row.meaningVi,
    exampleCn: row.exampleCn,
    exampleVi: row.exampleVi,
    hskLevel: row.hskLevel,
    imageData: row.imageData,
    currentStatus: row.status,
  }));
}

function getDeckCyclePrefKey(userId: string, deckId: string): string {
  return `deck_cycle_done:${userId}:${deckId}`;
}

function parseCompletedVocabIds(raw: string | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === 'string' && id.length > 0);
  } catch {
    return [];
  }
}

async function loadDeckCycleCompletedSet(
  userId: string,
  deckId: string,
): Promise<Set<string>> {
  const rows = await desktopStorageAdapter.query<{ value: string } & SqlRow>(
    'SELECT value FROM device_preferences WHERE key = ?',
    [getDeckCyclePrefKey(userId, deckId)],
  );
  return new Set(parseCompletedVocabIds(rows[0]?.value));
}

async function saveDeckCycleCompletedSet(
  userId: string,
  deckId: string,
  completedIds: ReadonlySet<string>,
): Promise<void> {
  const key = getDeckCyclePrefKey(userId, deckId);
  if (completedIds.size === 0) {
    await desktopStorageAdapter.execute(
      'DELETE FROM device_preferences WHERE key = ?',
      [key],
    );
    return;
  }
  await desktopStorageAdapter.execute(
    `INSERT INTO device_preferences (key, value)
     VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [key, JSON.stringify(Array.from(completedIds))],
  );
}

export async function markDeckCycleWordCompleted(
  userId: string,
  deckId: string,
  vocabId: string,
): Promise<void> {
  const [completedSet, activeRows] = await Promise.all([
    loadDeckCycleCompletedSet(userId, deckId),
    desktopStorageAdapter.query<{ id: string } & SqlRow>(
      `SELECT id FROM vocabularies
       WHERE deck_id = ? AND user_id = ? AND deleted_at IS NULL`,
      [deckId, userId],
    ),
  ]);

  const activeIds = new Set(activeRows.map((row) => row.id));
  if (!activeIds.has(vocabId)) {
    return;
  }

  completedSet.add(vocabId);
  const validCompleted = new Set(
    Array.from(completedSet).filter((id) => activeIds.has(id)),
  );

  // If every word in the deck has been answered correctly in this cycle, reset for the next cycle.
  if (activeIds.size > 0 && validCompleted.size >= activeIds.size) {
    await saveDeckCycleCompletedSet(userId, deckId, new Set());
    return;
  }

  await saveDeckCycleCompletedSet(userId, deckId, validCompleted);
}

export async function resetDeckCycleProgress(deckId: string): Promise<void> {
  const { userId } = await loadReviewRuntimeContext();
  await saveDeckCycleCompletedSet(userId, deckId, new Set());
}

export async function listReviewableDecks(): Promise<ReviewableDeckSummary[]> {
  const { userId } = await loadReviewRuntimeContext();
  const nowIso = new Date().toISOString();
  const cycleKeyPrefix = `deck_cycle_done:${userId}:`;

  const [rows, cyclePrefRows, activeVocabRows] = await Promise.all([
    desktopStorageAdapter.query<ReviewableDeckRow>(
      `SELECT d.id, d.name, COALESCE(d.description, '') AS description,
              d.is_active,
              COUNT(v.id) AS vocab_count,
              SUM(
                (CASE
                  WHEN v.id IS NOT NULL AND (s.status = 'new' OR s.next_review_at <= ?)
                  THEN 1 ELSE 0
                END) +
                (CASE
                  WHEN v.id IS NOT NULL
                    AND v.image_data IS NOT NULL
                    AND TRIM(v.image_data) != ''
                    AND (COALESCE(s.image_status, 'new') = 'new' OR COALESCE(s.image_next_review_at, s.next_review_at) <= ?)
                  THEN 1 ELSE 0
                END)
              ) AS due_count
       FROM decks d
       LEFT JOIN vocabularies v ON v.deck_id = d.id AND v.deleted_at IS NULL
       LEFT JOIN srs_progress s ON s.vocab_id = v.id AND s.deleted_at IS NULL
       WHERE d.user_id = ? AND d.deleted_at IS NULL
       GROUP BY d.id
       ORDER BY d.created_at DESC`,
      [nowIso, nowIso, userId],
    ),
    desktopStorageAdapter.query<{ key: string; value: string } & SqlRow>(
      'SELECT key, value FROM device_preferences WHERE key LIKE ?',
      [`${cycleKeyPrefix}%`],
    ),
    desktopStorageAdapter.query<{ id: string; deck_id: string } & SqlRow>(
      `SELECT id, deck_id FROM vocabularies
       WHERE user_id = ? AND deleted_at IS NULL`,
      [userId],
    ),
  ]);

  const activeIdsByDeck = new Map<string, Set<string>>();
  for (const row of activeVocabRows) {
    let set = activeIdsByDeck.get(row.deck_id);
    if (!set) {
      set = new Set<string>();
      activeIdsByDeck.set(row.deck_id, set);
    }
    set.add(row.id);
  }

  const completedByDeck = new Map<string, string[]>();
  for (const pref of cyclePrefRows) {
    const deckId = pref.key.slice(cycleKeyPrefix.length);
    completedByDeck.set(deckId, parseCompletedVocabIds(pref.value));
  }

  return rows.map((row) => {
    const vocabCount = Number(row.vocab_count);
    const activeIds = activeIdsByDeck.get(row.id) ?? new Set<string>();
    const rawCompleted = completedByDeck.get(row.id) ?? [];
    const reviewedInCycleCount = rawCompleted.filter((id) => activeIds.has(id)).length;
    const remainingInCycleCount =
      vocabCount === 0
        ? 0
        : reviewedInCycleCount >= vocabCount
          ? vocabCount
          : Math.max(0, vocabCount - reviewedInCycleCount);

    return {
      id: row.id,
      name: row.name,
      description: row.description,
      isActive: Number(row.is_active) !== 0,
      vocabCount,
      dueCount: Number(row.due_count ?? 0),
      reviewedInCycleCount:
        reviewedInCycleCount >= vocabCount ? 0 : reviewedInCycleCount,
      remainingInCycleCount,
    };
  });
}

export async function startDesktopReviewSession(options?: {
  deckId?: string;
  limit?: number | null;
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

    const [candidateRows, storedCompletedSet] = await Promise.all([
      desktopStorageAdapter.query<CandidateRow>(
        `SELECT v.id AS vocab_id, d.name AS deck_name, v.hanzi, v.traditional, v.pinyin,
                v.meaning_vi, v.example_cn, v.example_vi, v.hsk_level, v.image_data,
                COALESCE(s.status, 'new') AS status,
                COALESCE(s.next_review_at, v.created_at) AS next_review_at,
                COALESCE(s.image_status, 'new') AS image_status,
                COALESCE(s.image_next_review_at, v.created_at) AS image_next_review_at
         FROM vocabularies v
         INNER JOIN decks d ON d.id = v.deck_id
         LEFT JOIN srs_progress s ON s.vocab_id = v.id
         WHERE v.deck_id = ?
           AND v.user_id = ?
           AND d.deleted_at IS NULL
           AND v.deleted_at IS NULL
           AND (s.vocab_id IS NULL OR s.deleted_at IS NULL)`,
        [requestedDeckId, ctx.userId],
      ),
      loadDeckCycleCompletedSet(ctx.userId, requestedDeckId),
    ]);

    const activeVocabIds = new Set(candidateRows.map((row) => row.vocab_id));
    let validCompletedIds = Array.from(storedCompletedSet).filter((id) =>
      activeVocabIds.has(id),
    );
    if (activeVocabIds.size > 0 && validCompletedIds.length >= activeVocabIds.size) {
      await saveDeckCycleCompletedSet(ctx.userId, requestedDeckId, new Set());
      validCompletedIds = [];
    }

    const cards = toReviewCards(
      buildDeckReviewQueue(mapCandidateRows(candidateRows), {
        completedVocabIds: validCompletedIds,
        limit: options?.limit,
      }),
    );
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
            v.meaning_vi, v.example_cn, v.example_vi, v.hsk_level, v.image_data,
            s.status, s.next_review_at, s.image_status, s.image_next_review_at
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
  const cardMode: ReviewCardMode = input.cardMode === 'image' ? 'image' : 'word';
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
    card_mode: cardMode,
    quality,
    hint_level_used: input.hintLevelUsed,
    response_time_ms: Math.max(0, Math.round(input.responseTimeMs)),
    is_correct: input.isCorrect ? 1 : 0,
    reviewed_at: nowIso,
  };

  const statements: SqlStatement[] = [
    {
      sql: `INSERT INTO review_logs (
              id, user_id, vocab_id, session_id, device_id, card_mode,
              quality, hint_level_used, response_time_ms, is_correct, reviewed_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        logPayload.id,
        logPayload.user_id,
        logPayload.vocab_id,
        logPayload.session_id,
        logPayload.device_id,
        logPayload.card_mode,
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
    const [settingsRows, srsRows] = await Promise.all([
      desktopStorageAdapter.query<{ max_interval_days: number | null } & SqlRow>(
        'SELECT max_interval_days FROM user_settings WHERE user_id = ?',
        [input.userId],
      ),
      desktopStorageAdapter.query<SrsCurrentRow>(
        `SELECT vocab_id, user_id, status, ease_factor, interval_days,
                repetitions, lapses, next_review_at, last_reviewed_at,
                image_status, image_ease_factor, image_interval_days,
                image_repetitions, image_lapses, image_next_review_at, image_last_reviewed_at
         FROM srs_progress
         WHERE vocab_id = ? AND user_id = ? AND deleted_at IS NULL`,
        [input.vocabId, input.userId],
      ),
    ]);

    const rawMaxInterval = settingsRows[0]?.max_interval_days;
    const maxIntervalDays =
      rawMaxInterval !== null && rawMaxInterval !== undefined
        ? Math.max(0, Number(rawMaxInterval))
        : DEFAULT_MAX_INTERVAL_DAYS;

    const current = srsRows[0];
    if (current) {
      const srsPayload = {
        vocab_id: input.vocabId,
        user_id: input.userId,
        status: current.status,
        ease_factor: Number(current.ease_factor),
        interval_days: Number(current.interval_days),
        repetitions: Number(current.repetitions),
        lapses: Number(current.lapses),
        next_review_at: current.next_review_at,
        last_reviewed_at: current.last_reviewed_at,
        image_status: current.image_status ?? 'new',
        image_ease_factor: Number(current.image_ease_factor ?? 2.5),
        image_interval_days: Number(current.image_interval_days ?? 0),
        image_repetitions: Number(current.image_repetitions ?? 0),
        image_lapses: Number(current.image_lapses ?? 0),
        image_next_review_at: current.image_next_review_at ?? current.next_review_at,
        image_last_reviewed_at: current.image_last_reviewed_at,
        updated_at: nowIso,
        deleted_at: null,
      };

      if (cardMode === 'image') {
        const update = calculateNextSrs(
          {
            easeFactor: srsPayload.image_ease_factor,
            intervalDays: srsPayload.image_interval_days,
            repetitions: srsPayload.image_repetitions,
            lapses: srsPayload.image_lapses,
          },
          quality,
          nowMs,
          Math.random(),
          { maxIntervalDays },
        );
        srsPayload.image_status = update.status;
        srsPayload.image_ease_factor = update.easeFactor;
        srsPayload.image_interval_days = update.intervalDays;
        srsPayload.image_repetitions = update.repetitions;
        srsPayload.image_lapses = update.lapses;
        srsPayload.image_next_review_at = update.nextReviewAt;
        srsPayload.image_last_reviewed_at = nowIso;
      } else {
        const update = calculateNextSrs(
          {
            easeFactor: srsPayload.ease_factor,
            intervalDays: srsPayload.interval_days,
            repetitions: srsPayload.repetitions,
            lapses: srsPayload.lapses,
          },
          quality,
          nowMs,
          Math.random(),
          { maxIntervalDays },
        );
        srsPayload.status = update.status;
        srsPayload.ease_factor = update.easeFactor;
        srsPayload.interval_days = update.intervalDays;
        srsPayload.repetitions = update.repetitions;
        srsPayload.lapses = update.lapses;
        srsPayload.next_review_at = update.nextReviewAt;
        srsPayload.last_reviewed_at = nowIso;
      }

      statements.push(
        {
          sql: `UPDATE srs_progress
                SET status = ?, ease_factor = ?, interval_days = ?,
                    repetitions = ?, lapses = ?, next_review_at = ?, last_reviewed_at = ?,
                    image_status = ?, image_ease_factor = ?, image_interval_days = ?,
                    image_repetitions = ?, image_lapses = ?, image_next_review_at = ?, image_last_reviewed_at = ?,
                    updated_at = ?
                WHERE vocab_id = ? AND user_id = ?`,
          params: [
            srsPayload.status,
            srsPayload.ease_factor,
            srsPayload.interval_days,
            srsPayload.repetitions,
            srsPayload.lapses,
            srsPayload.next_review_at,
            srsPayload.last_reviewed_at,
            srsPayload.image_status,
            srsPayload.image_ease_factor,
            srsPayload.image_interval_days,
            srsPayload.image_repetitions,
            srsPayload.image_lapses,
            srsPayload.image_next_review_at,
            srsPayload.image_last_reviewed_at,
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
