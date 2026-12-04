import { describe, expect, it, vi } from 'vitest';
import type {
  ExecuteResult,
  SqlParams,
  SqlRow,
  SqlStatement,
  StorageAdapter,
} from '../db/storage.adapter';
import { createRealtimeSyncListener } from './realtimeClient';
import { createSyncEngine } from './syncEngine';
import type { SyncOutboxRecord, SyncTransport } from './sync.types';

function createMockStorage(initialOutbox: SyncOutboxRecord[] = []) {
  let outbox = [...initialOutbox];
  const prefs = new Map<string, string>();
  const executedBatches: SqlStatement[][] = [];
  const guestDecks: SqlRow[] = [
    {
      id: 'deck-1',
      user_id: 'local_guest',
      name: 'HSK 1',
      description: '',
      source: 'user',
      is_active: 1,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
      deleted_at: null,
    },
  ];

  const storage: StorageAdapter = {
    async initializeSchema() {},
    async query<T extends SqlRow = SqlRow>(
      sql: string,
      params: SqlParams = [],
    ): Promise<T[]> {
      if (sql.includes('COUNT(*) AS total FROM sync_outbox')) {
        return [{ total: outbox.length } as unknown as T];
      }
      if (sql.includes('FROM sync_outbox')) {
        const limit = Number(params[0] ?? 200);
        return outbox.slice(0, limit).map((item) => ({
          id: item.id,
          table_name: item.tableName,
          record_id: item.recordId,
          operation: item.operation,
          payload_json: item.payloadJson,
          created_at: item.createdAt,
          retry_count: item.retryCount,
          last_error: item.lastError,
        })) as unknown as T[];
      }
      if (sql.includes("key = 'last_pulled_cursor'")) {
        const val = prefs.get('last_pulled_cursor');
        return val ? ([{ value: val }] as unknown as T[]) : [];
      }
      if (sql.includes("FROM decks WHERE user_id = 'local_guest'")) {
        return guestDecks as unknown as T[];
      }
      return [];
    },
    async execute(sql: string, params: SqlParams = []): Promise<ExecuteResult> {
      if (sql.startsWith('DELETE FROM sync_outbox WHERE id IN')) {
        const ids = new Set(params.map(Number));
        outbox = outbox.filter((item) => !ids.has(item.id));
        return { rowsAffected: ids.size };
      }
      if (sql.startsWith('UPDATE sync_outbox')) {
        const errMsg = String(params[0] ?? '');
        const ids = new Set(params.slice(1).map(Number));
        outbox = outbox.map((item) =>
          ids.has(item.id)
            ? { ...item, retryCount: item.retryCount + 1, lastError: errMsg }
            : item,
        );
        return { rowsAffected: ids.size };
      }
      return { rowsAffected: 0 };
    },
    async executeBatch(statements: readonly SqlStatement[]): Promise<void> {
      executedBatches.push([...statements]);
      for (const stmt of statements) {
        if (stmt.sql.includes("'last_pulled_cursor'") && stmt.params?.[0]) {
          prefs.set('last_pulled_cursor', String(stmt.params[0]));
        }
      }
    },
  };

  return {
    storage,
    getOutbox: () => outbox,
    getPrefs: () => prefs,
    getExecutedBatches: () => executedBatches,
  };
}

describe('syncEngine', () => {
  it('skips sync when offline or in guest mode', async () => {
    const { storage } = createMockStorage();
    const transport: SyncTransport = {
      pushOutboxBatch: vi.fn(),
      pullChanges: vi.fn(),
    };
    const engine = createSyncEngine(storage, transport);

    const offlineRes = await engine.syncNow({
      userId: 'user-1',
      deviceId: 'dev-1',
      isOnline: false,
    });
    expect(offlineRes.skipped).toBe(true);
    expect(offlineRes.reason).toBe('offline');

    const guestRes = await engine.syncNow({
      userId: 'local_guest',
      deviceId: 'dev-1',
      isOnline: true,
    });
    expect(guestRes.skipped).toBe(true);
    expect(guestRes.reason).toBe('guest_mode');
  });

  it('pushes outbox in chunks, pulls delta changes, updates cursor, and broadcasts ping', async () => {
    const outboxItems: SyncOutboxRecord[] = Array.from({ length: 5 }, (_, i) => ({
      id: i + 1,
      tableName: 'decks',
      recordId: `deck-${i + 1}`,
      operation: 'upsert',
      payloadJson: JSON.stringify({ id: `deck-${i + 1}` }),
      createdAt: '2026-12-01T00:00:00Z',
      retryCount: 0,
      lastError: null,
    }));

    const mock = createMockStorage(outboxItems);
    const pushBatches: number[] = [];
    const broadcastSyncPing = vi.fn().mockResolvedValue(undefined);

    const transport: SyncTransport = {
      async pushOutboxBatch(_deviceId, batch) {
        pushBatches.push(batch.length);
        return batch.map((b) => b.id);
      },
      async pullChanges() {
        return {
          changes: {
            decks: [
              {
                id: 'remote-deck',
                user_id: 'user-1',
                name: 'Remote HSK',
                description: '',
                source: 'user',
                is_active: true,
                created_at: '2026-12-02T00:00:00Z',
                updated_at: '2026-12-02T00:00:00Z',
                deleted_at: null,
              },
            ],
            vocabularies: [],
            srs_progress: [],
            review_logs: [],
            user_settings: [],
          },
          nextCursor: '2026-12-02T10:00:00Z',
        };
      },
      broadcastSyncPing,
    };

    const engine = createSyncEngine(mock.storage, transport, { batchSize: 2 });
    const result = await engine.syncNow({
      userId: 'user-1',
      deviceId: 'win-1',
      isOnline: true,
    });

    expect(pushBatches).toEqual([2, 2, 1]);
    expect(mock.getOutbox()).toHaveLength(0);
    expect(result.pushedCount).toBe(5);
    expect(result.pulledCount).toBe(1);
    expect(mock.getPrefs().get('last_pulled_cursor')).toBe('2026-12-02T10:00:00Z');
    expect(broadcastSyncPing).toHaveBeenCalledWith('user-1', 'win-1');
  });

  it('increments retry_count and stores last_error when push fails', async () => {
    const mock = createMockStorage([
      {
        id: 10,
        tableName: 'vocabularies',
        recordId: 'v-1',
        operation: 'upsert',
        payloadJson: '{}',
        createdAt: '2026-12-01T00:00:00Z',
        retryCount: 0,
        lastError: null,
      },
    ]);

    const transport: SyncTransport = {
      async pushOutboxBatch() {
        throw new Error('Network timeout');
      },
      pullChanges: vi.fn(),
    };

    const engine = createSyncEngine(mock.storage, transport);
    await expect(
      engine.syncNow({ userId: 'user-1', deviceId: 'win-1', isOnline: true }),
    ).rejects.toThrow('Network timeout');

    expect(mock.getOutbox()[0]?.retryCount).toBe(1);
    expect(mock.getOutbox()[0]?.lastError).toBe('Network timeout');
  });

  it('migrates local_guest records and enqueues them to sync_outbox', async () => {
    const mock = createMockStorage();
    const transport: SyncTransport = {
      pushOutboxBatch: vi.fn(),
      pullChanges: vi.fn(),
    };
    const engine = createSyncEngine(mock.storage, transport);

    const migratedCount = await engine.migrateGuestUserToAccount(
      'uuid-user-123',
      '2026-12-02T10:00:00Z',
    );
    expect(migratedCount).toBe(1);

    const lastBatch = mock.getExecutedBatches()[0] ?? [];
    const outboxInsert = lastBatch.find((s) =>
      s.sql.includes('INSERT INTO sync_outbox'),
    );
    expect(outboxInsert).toBeDefined();
    expect(outboxInsert?.params?.[0]).toBe('decks');
    expect(outboxInsert?.params?.[1]).toBe('deck-1');
  });
});

describe('realtimeClient', () => {
  it('ignores pings from the same device and triggers callback for other devices', () => {
    const holder: {
      listener: ((p: { senderDeviceId: string; sentAt: string }) => void) | null;
    } = { listener: null };
    const onRemote = vi.fn();

    const unsubscribe = createRealtimeSyncListener(
      {
        subscribe(cb) {
          holder.listener = cb;
          return () => {
            holder.listener = null;
          };
        },
      },
      'win-1',
      onRemote,
    );

    holder.listener?.({ senderDeviceId: 'win-1', sentAt: '2026-12-02T10:00:00Z' });
    expect(onRemote).not.toHaveBeenCalled();

    holder.listener?.({ senderDeviceId: 'ios-1', sentAt: '2026-12-02T10:00:01Z' });
    expect(onRemote).toHaveBeenCalledTimes(1);

    unsubscribe();
    expect(holder.listener).toBeNull();
  });
});
