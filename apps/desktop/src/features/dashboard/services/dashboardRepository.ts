import { UNIFIED_SCHEMA_STATEMENTS, type SqlRow } from '@hanzipop/core';
import { desktopStorageAdapter } from '@/shared/adapters/desktopStorageAdapter';
import { invokeCommand } from '@/shared/lib/tauri';
import type { DashboardStats, SrsBreakdown } from '../types/dashboard.types';

interface PrefRow extends SqlRow {
  value: string;
}

interface BreakdownRow extends SqlRow {
  status: string;
  total: number;
}

interface LogRow extends SqlRow {
  vocab_id: string;
  reviewed_at: string;
  is_correct: number;
}

interface CountRow extends SqlRow {
  total: number;
}

interface SettingsQuotaRow extends SqlRow {
  new_words_per_day: number;
}

interface LeechRow extends SqlRow {
  vocab_id: string;
  hanzi: string;
  pinyin: string;
  meaning_vi: string;
  deck_name: string;
  lapses: number;
  status: string;
}

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function getDashboardStats(): Promise<DashboardStats> {
  await desktopStorageAdapter.initializeSchema(UNIFIED_SCHEMA_STATEMENTS);

  const prefRows = await desktopStorageAdapter.query<PrefRow>(
    "SELECT value FROM device_preferences WHERE key = 'active_user_id'",
  );
  const userId = prefRows[0]?.value?.trim() || 'local_guest';

  const breakdownRows = await desktopStorageAdapter.query<BreakdownRow>(
    `SELECT COALESCE(s.status, 'new') AS status, COUNT(*) AS total
     FROM vocabularies v
     INNER JOIN decks d ON d.id = v.deck_id
     LEFT JOIN srs_progress s ON s.vocab_id = v.id AND s.deleted_at IS NULL
     WHERE v.user_id = ?
       AND v.deleted_at IS NULL
       AND d.deleted_at IS NULL
     GROUP BY COALESCE(s.status, 'new')`,
    [userId],
  );

  const srsBreakdown: SrsBreakdown = {
    newCount: 0,
    learningCount: 0,
    reviewCount: 0,
    masteredCount: 0,
  };

  for (const row of breakdownRows) {
    const count = Number(row.total);
    switch (row.status) {
      case 'new':
        srsBreakdown.newCount += count;
        break;
      case 'learning':
        srsBreakdown.learningCount += count;
        break;
      case 'review':
        srsBreakdown.reviewCount += count;
        break;
      case 'mastered':
        srsBreakdown.masteredCount += count;
        break;
      default:
        srsBreakdown.newCount += count;
    }
  }

  const totalVocabCount =
    srsBreakdown.newCount +
    srsBreakdown.learningCount +
    srsBreakdown.reviewCount +
    srsBreakdown.masteredCount;

  const now = new Date();
  const nowIso = now.toISOString();
  const todayKey = toLocalDateKey(now);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yesterdayKey = toLocalDateKey(yesterday);
  const sevenDaysAgoMs = now.getTime() - 7 * 86_400_000;

  const logs = await desktopStorageAdapter.query<LogRow>(
    'SELECT vocab_id, reviewed_at, is_correct FROM review_logs WHERE user_id = ?',
    [userId],
  );

  const activeDateKeys = new Set<string>();
  const todayVocabIds = new Set<string>();
  const heatmapCounts = new Map<string, number>();
  let total7d = 0;
  let correct7d = 0;

  for (const log of logs) {
    const parsed = new Date(log.reviewed_at);
    if (Number.isNaN(parsed.getTime())) continue;
    const key = toLocalDateKey(parsed);
    activeDateKeys.add(key);
    heatmapCounts.set(key, (heatmapCounts.get(key) ?? 0) + 1);
    if (key === todayKey) {
      todayVocabIds.add(log.vocab_id);
    }
    if (parsed.getTime() >= sevenDaysAgoMs) {
      total7d += 1;
      if (Number(log.is_correct) === 1) {
        correct7d += 1;
      }
    }
  }

  let currentStreak = 0;
  let cursorDate: Date | null = activeDateKeys.has(todayKey)
    ? new Date(now)
    : activeDateKeys.has(yesterdayKey)
      ? yesterday
      : null;

  while (cursorDate) {
    const key = toLocalDateKey(cursorDate);
    if (!activeDateKeys.has(key)) break;
    currentStreak += 1;
    cursorDate.setDate(cursorDate.getDate() - 1);
  }

  const heatmap90Days = Array.from({ length: 90 }, (_, idx) => {
    const d = new Date(now);
    d.setDate(now.getDate() - (89 - idx));
    const dateKey = toLocalDateKey(d);
    return {
      date: dateKey,
      count: heatmapCounts.get(dateKey) ?? 0,
    };
  });

  const retentionRate7Days =
    total7d > 0 ? Math.round((correct7d / total7d) * 1000) / 10 : null;

  // Due count (due review/learning + remaining new quota)
  const settingsRows = await desktopStorageAdapter.query<SettingsQuotaRow>(
    'SELECT new_words_per_day FROM user_settings WHERE user_id = ?',
    [userId],
  );
  const newWordsPerDay = Number(settingsRows[0]?.new_words_per_day ?? 15);

  const [dueRows, totalNewRows, learnedTodayRows, leechRows] = await Promise.all([
    desktopStorageAdapter.query<CountRow>(
      `SELECT (
         SELECT COUNT(*)
         FROM srs_progress s
         INNER JOIN vocabularies v ON v.id = s.vocab_id
         INNER JOIN decks d ON d.id = v.deck_id
         WHERE s.user_id = ?
           AND d.is_active = 1
           AND d.deleted_at IS NULL
           AND v.deleted_at IS NULL
           AND s.deleted_at IS NULL
           AND s.status != 'new'
           AND s.next_review_at <= ?
       ) + (
         SELECT COUNT(*)
         FROM srs_progress s
         INNER JOIN vocabularies v ON v.id = s.vocab_id
         INNER JOIN decks d ON d.id = v.deck_id
         WHERE s.user_id = ?
           AND d.is_active = 1
           AND d.deleted_at IS NULL
           AND v.deleted_at IS NULL
           AND s.deleted_at IS NULL
           AND v.image_data IS NOT NULL
           AND TRIM(v.image_data) != ''
           AND s.image_status != 'new'
           AND COALESCE(s.image_next_review_at, s.next_review_at) <= ?
       ) AS total`,
      [userId, nowIso, userId, nowIso],
    ),
    desktopStorageAdapter.query<CountRow>(
      `SELECT (
         SELECT COUNT(*)
         FROM srs_progress s
         INNER JOIN vocabularies v ON v.id = s.vocab_id
         INNER JOIN decks d ON d.id = v.deck_id
         WHERE s.user_id = ?
           AND d.is_active = 1
           AND d.deleted_at IS NULL
           AND v.deleted_at IS NULL
           AND s.deleted_at IS NULL
           AND s.status = 'new'
       ) + (
         SELECT COUNT(*)
         FROM srs_progress s
         INNER JOIN vocabularies v ON v.id = s.vocab_id
         INNER JOIN decks d ON d.id = v.deck_id
         WHERE s.user_id = ?
           AND d.is_active = 1
           AND d.deleted_at IS NULL
           AND v.deleted_at IS NULL
           AND s.deleted_at IS NULL
           AND v.image_data IS NOT NULL
           AND TRIM(v.image_data) != ''
           AND s.image_status = 'new'
       ) AS total`,
      [userId, userId],
    ),
    desktopStorageAdapter.query<CountRow>(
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
      [
        userId,
        new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString(),
        new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString(),
      ],
    ),
    desktopStorageAdapter.query<LeechRow>(
      `SELECT v.id AS vocab_id, v.hanzi, v.pinyin, v.meaning_vi,
              d.name AS deck_name, s.lapses, s.status
       FROM srs_progress s
       INNER JOIN vocabularies v ON v.id = s.vocab_id
       INNER JOIN decks d ON d.id = v.deck_id
       WHERE s.user_id = ?
         AND v.deleted_at IS NULL
         AND d.deleted_at IS NULL
         AND s.deleted_at IS NULL
         AND s.lapses > 0
       ORDER BY s.lapses DESC, s.updated_at DESC
       LIMIT 10`,
      [userId],
    ),
  ]);

  const overdueCount = Number(dueRows[0]?.total ?? 0);
  const totalNew = Number(totalNewRows[0]?.total ?? 0);
  const learnedToday = Number(learnedTodayRows[0]?.total ?? 0);
  const availableNew = Math.min(totalNew, Math.max(0, newWordsPerDay - learnedToday));

  return {
    currentStreak,
    reviewedTodayCount: todayVocabIds.size,
    dueCount: overdueCount + availableNew,
    masteredCount: srsBreakdown.masteredCount,
    totalVocabCount,
    retentionRate7Days,
    srsBreakdown,
    heatmap90Days,
    leeches: leechRows.map((r) => ({
      vocabId: r.vocab_id,
      hanzi: r.hanzi,
      pinyin: r.pinyin,
      meaningVi: r.meaning_vi,
      deckName: r.deck_name,
      lapses: Number(r.lapses),
      status: r.status,
    })),
  };
}

export async function triggerReviewNow(): Promise<void> {
  return invokeCommand<void>('scheduler_trigger_now');
}
