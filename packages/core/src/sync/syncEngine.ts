import type { SqlRow, SqlStatement, StorageAdapter } from '../db/storage.adapter';
import type { SyncTableName } from '../types/domain.types';
import type {
  SyncChangesBundle,
  SyncOutboxRecord,
  SyncRunResult,
  SyncTransport,
} from './sync.types';

const DEFAULT_BATCH_SIZE = 200;

interface OutboxSqlRow extends SqlRow {
  id: number;
  table_name: string;
  record_id: string;
  operation: string;
  payload_json: string;
  created_at: string;
  retry_count: number;
  last_error: string | null;
}

interface CountSqlRow extends SqlRow {
  total: number;
}

interface PrefSqlRow extends SqlRow {
  value: string;
}

function toSqliteBool(val: boolean | number): number {
  return val === true || val === 1 ? 1 : 0;
}

function buildApplyPullStatements(
  changes: SyncChangesBundle,
  nextCursor: string,
): { statements: SqlStatement[]; pulledCount: number } {
  const statements: SqlStatement[] = [];
  let pulledCount = 0;

  for (const deck of changes.decks) {
    pulledCount += 1;
    statements.push({
      sql: `INSERT INTO decks (
              id, user_id, name, description, source, is_active, created_at, updated_at, deleted_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
              name = excluded.name,
              description = excluded.description,
              source = excluded.source,
              is_active = excluded.is_active,
              updated_at = excluded.updated_at,
              deleted_at = excluded.deleted_at
            WHERE excluded.updated_at >= decks.updated_at`,
      params: [
        deck.id,
        deck.user_id,
        deck.name,
        deck.description,
        deck.source,
        toSqliteBool(deck.is_active),
        deck.created_at,
        deck.updated_at,
        deck.deleted_at,
      ],
    });
  }

  for (const vocab of changes.vocabularies) {
    pulledCount += 1;
    statements.push({
      sql: `INSERT INTO vocabularies (
              id, deck_id, user_id, hanzi, traditional, pinyin, meaning_vi,
              example_cn, example_vi, hsk_level, image_data, created_at, updated_at, deleted_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
              deck_id = excluded.deck_id,
              hanzi = excluded.hanzi,
              traditional = excluded.traditional,
              pinyin = excluded.pinyin,
              meaning_vi = excluded.meaning_vi,
              example_cn = excluded.example_cn,
              example_vi = excluded.example_vi,
              hsk_level = excluded.hsk_level,
              image_data = excluded.image_data,
              updated_at = excluded.updated_at,
              deleted_at = excluded.deleted_at
            WHERE excluded.updated_at >= vocabularies.updated_at`,
      params: [
        vocab.id,
        vocab.deck_id,
        vocab.user_id,
        vocab.hanzi,
        vocab.traditional,
        vocab.pinyin,
        vocab.meaning_vi,
        vocab.example_cn,
        vocab.example_vi,
        vocab.hsk_level,
        vocab.image_data ?? null,
        vocab.created_at,
        vocab.updated_at,
        vocab.deleted_at,
      ],
    });
  }

  for (const srs of changes.srs_progress) {
    pulledCount += 1;
    statements.push({
      sql: `INSERT INTO srs_progress (
              vocab_id, user_id, status, ease_factor, interval_days,
              repetitions, lapses, next_review_at, last_reviewed_at,
              image_status, image_ease_factor, image_interval_days,
              image_repetitions, image_lapses, image_next_review_at, image_last_reviewed_at,
              updated_at, deleted_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(vocab_id) DO UPDATE SET
              status = excluded.status,
              ease_factor = excluded.ease_factor,
              interval_days = excluded.interval_days,
              repetitions = excluded.repetitions,
              lapses = MAX(srs_progress.lapses, excluded.lapses),
              next_review_at = excluded.next_review_at,
              last_reviewed_at = excluded.last_reviewed_at,
              image_status = excluded.image_status,
              image_ease_factor = excluded.image_ease_factor,
              image_interval_days = excluded.image_interval_days,
              image_repetitions = excluded.image_repetitions,
              image_lapses = MAX(srs_progress.image_lapses, excluded.image_lapses),
              image_next_review_at = excluded.image_next_review_at,
              image_last_reviewed_at = excluded.image_last_reviewed_at,
              updated_at = excluded.updated_at,
              deleted_at = excluded.deleted_at
            WHERE MAX(
                COALESCE(excluded.last_reviewed_at, excluded.updated_at),
                COALESCE(excluded.image_last_reviewed_at, excluded.updated_at)
              ) >= MAX(
                COALESCE(srs_progress.last_reviewed_at, srs_progress.updated_at),
                COALESCE(srs_progress.image_last_reviewed_at, srs_progress.updated_at)
              )`,
      params: [
        srs.vocab_id,
        srs.user_id,
        srs.status,
        srs.ease_factor,
        srs.interval_days,
        srs.repetitions,
        srs.lapses,
        srs.next_review_at,
        srs.last_reviewed_at,
        srs.image_status ?? 'new',
        srs.image_ease_factor ?? 2.5,
        srs.image_interval_days ?? 0,
        srs.image_repetitions ?? 0,
        srs.image_lapses ?? 0,
        srs.image_next_review_at ?? srs.next_review_at,
        srs.image_last_reviewed_at ?? null,
        srs.updated_at,
        srs.deleted_at,
      ],
    });
  }

  for (const log of changes.review_logs) {
    pulledCount += 1;
    statements.push({
      sql: `INSERT OR IGNORE INTO review_logs (
              id, user_id, vocab_id, session_id, device_id, card_mode,
              quality, hint_level_used, response_time_ms, is_correct, reviewed_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        log.id,
        log.user_id,
        log.vocab_id,
        log.session_id,
        log.device_id,
        log.card_mode ?? 'word',
        log.quality,
        log.hint_level_used,
        log.response_time_ms,
        toSqliteBool(log.is_correct),
        log.reviewed_at,
      ],
    });
  }

  for (const settings of changes.user_settings) {
    pulledCount += 1;
    statements.push({
      sql: `INSERT INTO user_settings (
              user_id, schedule_times_json, schedule_days_json,
              words_per_session, new_words_per_day, max_interval_days, strict_mode,
              ignore_vn_diacritics, auto_play_audio, updated_at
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
              updated_at = excluded.updated_at
            WHERE excluded.updated_at >= user_settings.updated_at`,
      params: [
        settings.user_id,
        settings.schedule_times_json,
        settings.schedule_days_json,
        settings.words_per_session,
        settings.new_words_per_day,
        settings.max_interval_days ?? 365,
        toSqliteBool(settings.strict_mode),
        toSqliteBool(settings.ignore_vn_diacritics),
        toSqliteBool(settings.auto_play_audio),
        settings.updated_at,
      ],
    });
  }

  statements.push({
    sql: `INSERT INTO device_preferences (key, value) VALUES ('last_pulled_cursor', ?)
          ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    params: [nextCursor],
  });

  return { statements, pulledCount };
}

export function createSyncEngine(
  storage: StorageAdapter,
  transport: SyncTransport,
  options?: { batchSize?: number },
) {
  const batchSize = Math.max(1, options?.batchSize ?? DEFAULT_BATCH_SIZE);

  async function getPendingOutboxCount(): Promise<number> {
    const rows = await storage.query<CountSqlRow>(
      'SELECT COUNT(*) AS total FROM sync_outbox',
    );
    return Number(rows[0]?.total ?? 0);
  }

  async function pushPendingOutbox(deviceId: string): Promise<number> {
    let totalPushed = 0;

    while (true) {
      const rows = await storage.query<OutboxSqlRow>(
        `SELECT id, table_name, record_id, operation, payload_json,
                created_at, retry_count, last_error
         FROM sync_outbox
         ORDER BY id ASC
         LIMIT ?`,
        [batchSize],
      );

      if (rows.length === 0) {
        break;
      }

      const batch: SyncOutboxRecord[] = rows.map((row) => ({
        id: Number(row.id),
        tableName: row.table_name as SyncTableName,
        recordId: row.record_id,
        operation: row.operation === 'delete' ? 'delete' : 'upsert',
        payloadJson: row.payload_json,
        createdAt: row.created_at,
        retryCount: Number(row.retry_count),
        lastError: row.last_error,
      }));

      try {
        const acknowledgedIds = await transport.pushOutboxBatch(deviceId, batch);
        if (acknowledgedIds.length === 0) {
          break;
        }

        const placeholders = acknowledgedIds.map(() => '?').join(', ');
        await storage.execute(
          `DELETE FROM sync_outbox WHERE id IN (${placeholders})`,
          acknowledgedIds,
        );
        totalPushed += acknowledgedIds.length;
      } catch (err) {
        const errorMessage =
          err instanceof Error ? err.message : 'Sync push failed';
        const failedIds = batch.map((b) => b.id);
        const placeholders = failedIds.map(() => '?').join(', ');
        await storage.execute(
          `UPDATE sync_outbox
           SET retry_count = retry_count + 1, last_error = ?
           WHERE id IN (${placeholders})`,
          [errorMessage, ...failedIds],
        );
        throw err;
      }
    }

    return totalPushed;
  }

  async function pullRemoteDelta(deviceId: string): Promise<{
    pulledCount: number;
    nextCursor: string;
  }> {
    const cursorRows = await storage.query<PrefSqlRow>(
      "SELECT value FROM device_preferences WHERE key = 'last_pulled_cursor'",
    );
    const lastCursor = cursorRows[0]?.value?.trim() || null;

    const response = await transport.pullChanges(lastCursor, deviceId);
    const { statements, pulledCount } = buildApplyPullStatements(
      response.changes,
      response.nextCursor,
    );

    await storage.executeBatch(statements);

    return {
      pulledCount,
      nextCursor: response.nextCursor,
    };
  }

  async function syncNow(params: {
    userId: string;
    deviceId: string;
    isOnline: boolean;
  }): Promise<SyncRunResult> {
    if (!params.isOnline) {
      return {
        skipped: true,
        reason: 'offline',
        pushedCount: 0,
        pulledCount: 0,
        nextCursor: null,
      };
    }

    if (!params.userId || params.userId === 'local_guest') {
      return {
        skipped: true,
        reason: 'guest_mode',
        pushedCount: 0,
        pulledCount: 0,
        nextCursor: null,
      };
    }

    const pushedCount = await pushPendingOutbox(params.deviceId);
    const { pulledCount, nextCursor } = await pullRemoteDelta(params.deviceId);

    if (pushedCount > 0 && transport.broadcastSyncPing) {
      await transport.broadcastSyncPing(params.userId, params.deviceId);
    }

    return {
      skipped: false,
      pushedCount,
      pulledCount,
      nextCursor,
    };
  }

  async function migrateGuestUserToAccount(
    newUserId: string,
    nowIso: string = new Date().toISOString(),
  ): Promise<number> {
    if (!newUserId || newUserId === 'local_guest') {
      return 0;
    }

    const [guestDecks, guestVocabs, guestSrs, guestLogs, guestSettings, existingTargetSettings] =
      await Promise.all([
        storage.query<SqlRow>("SELECT * FROM decks WHERE user_id = 'local_guest'"),
        storage.query<SqlRow>("SELECT * FROM vocabularies WHERE user_id = 'local_guest'"),
        storage.query<SqlRow>("SELECT * FROM srs_progress WHERE user_id = 'local_guest'"),
        storage.query<SqlRow>("SELECT * FROM review_logs WHERE user_id = 'local_guest'"),
        storage.query<SqlRow>("SELECT * FROM user_settings WHERE user_id = 'local_guest'"),
        storage.query<SqlRow>('SELECT user_id FROM user_settings WHERE user_id = ?', [
          newUserId,
        ]),
      ]);

    const statements: SqlStatement[] = [
      {
        sql: "UPDATE decks SET user_id = ? WHERE user_id = 'local_guest'",
        params: [newUserId],
      },
      {
        sql: "UPDATE vocabularies SET user_id = ? WHERE user_id = 'local_guest'",
        params: [newUserId],
      },
      {
        sql: "UPDATE srs_progress SET user_id = ? WHERE user_id = 'local_guest'",
        params: [newUserId],
      },
      {
        sql: "UPDATE review_logs SET user_id = ? WHERE user_id = 'local_guest'",
        params: [newUserId],
      },
    ];

    if (existingTargetSettings.length > 0) {
      statements.push({
        sql: "DELETE FROM user_settings WHERE user_id = 'local_guest'",
      });
    } else if (guestSettings.length > 0) {
      statements.push({
        sql: "UPDATE user_settings SET user_id = ? WHERE user_id = 'local_guest'",
        params: [newUserId],
      });
    }

    statements.push({
      sql: `INSERT INTO device_preferences (key, value) VALUES ('active_user_id', ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      params: [newUserId],
    });

    const enqueue = (
      tableName: SyncTableName,
      recordId: string,
      row: SqlRow,
      deletedAt: unknown,
    ): void => {
      const op = deletedAt ? 'delete' : 'upsert';
      const migratedRow = { ...row, user_id: newUserId };
      statements.push({
        sql: `INSERT INTO sync_outbox (
                table_name, record_id, operation, payload_json, created_at
              ) VALUES (?, ?, ?, ?, ?)`,
        params: [tableName, recordId, op, JSON.stringify(migratedRow), nowIso],
      });
    };

    for (const row of guestDecks) {
      enqueue('decks', String(row.id), row, row.deleted_at);
    }
    for (const row of guestVocabs) {
      enqueue('vocabularies', String(row.id), row, row.deleted_at);
    }
    for (const row of guestSrs) {
      enqueue('srs_progress', String(row.vocab_id), row, row.deleted_at);
    }
    for (const row of guestLogs) {
      enqueue('review_logs', String(row.id), row, null);
    }
    if (existingTargetSettings.length === 0 && guestSettings[0]) {
      enqueue('user_settings', newUserId, guestSettings[0], null);
    }

    await storage.executeBatch(statements);

    return (
      guestDecks.length +
      guestVocabs.length +
      guestSrs.length +
      guestLogs.length +
      (existingTargetSettings.length === 0 ? guestSettings.length : 0)
    );
  }

  return {
    getPendingOutboxCount,
    pushPendingOutbox,
    pullRemoteDelta,
    syncNow,
    migrateGuestUserToAccount,
  };
}
