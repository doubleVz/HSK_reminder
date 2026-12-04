import {
  createRealtimeSyncListener,
  createSyncEngine,
  UNIFIED_SCHEMA_STATEMENTS,
  type RealtimeChannelPort,
  type RealtimePingPayload,
  type SqlRow,
  type SyncStatus,
} from '@hanzipop/core';
import { create } from 'zustand';
import { desktopStorageAdapter } from '@/shared/adapters/desktopStorageAdapter';
import {
  isSupabaseConfigured,
  supabase,
  supabaseSyncTransport,
} from '@/shared/lib/supabase';
import { isTauriRuntime } from '@/shared/lib/tauri';

interface PrefSqlRow extends SqlRow {
  key: string;
  value: string;
}

const syncEngine = createSyncEngine(desktopStorageAdapter, supabaseSyncTransport);

interface SyncStoreState {
  activeUserId: string;
  activeEmail: string | null;
  deviceId: string;
  syncStatus: SyncStatus;
  pendingCount: number;
  lastSyncedAt: string | null;
  syncError: string | null;
  setIdentity: (userId: string, email: string | null, deviceId?: string) => void;
  setSyncState: (partial: Partial<SyncStoreState>) => void;
}

export const useSyncStore = create<SyncStoreState>((set) => ({
  activeUserId: 'local_guest',
  activeEmail: null,
  deviceId: 'desktop-windows',
  syncStatus: 'idle',
  pendingCount: 0,
  lastSyncedAt: null,
  syncError: null,
  setIdentity: (activeUserId, activeEmail, deviceId) =>
    set((prev) => ({
      activeUserId,
      activeEmail,
      deviceId: deviceId ?? prev.deviceId,
    })),
  setSyncState: (partial) => set(partial),
}));

export async function refreshSyncMetadata(): Promise<{
  userId: string;
  deviceId: string;
  pendingCount: number;
}> {
  if (!isTauriRuntime()) {
    return {
      userId: 'local_guest',
      deviceId: 'desktop-windows',
      pendingCount: 0,
    };
  }

  await desktopStorageAdapter.initializeSchema(UNIFIED_SCHEMA_STATEMENTS);
  const rows = await desktopStorageAdapter.query<PrefSqlRow>(
    "SELECT key, value FROM device_preferences WHERE key IN ('active_user_id', 'device_id', 'last_pulled_cursor')",
  );
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const userId = map.get('active_user_id')?.trim() || 'local_guest';
  const deviceId = map.get('device_id')?.trim() || 'desktop-windows';
  const lastCursor = map.get('last_pulled_cursor') ?? null;
  const pendingCount = await syncEngine.getPendingOutboxCount();

  useSyncStore.getState().setSyncState({
    activeUserId: userId,
    deviceId,
    pendingCount,
    lastSyncedAt: lastCursor,
  });

  return { userId, deviceId, pendingCount };
}

export async function syncWithCloudNow(): Promise<{ pulledCount: number }> {
  const store = useSyncStore.getState();
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;

  if (!isOnline) {
    const pendingCount = isTauriRuntime()
      ? await syncEngine.getPendingOutboxCount()
      : 0;
    store.setSyncState({
      syncStatus: 'offline',
      pendingCount,
      syncError: null,
    });
    return { pulledCount: 0 };
  }

  if (!isTauriRuntime() || !isSupabaseConfigured() || !supabase) {
    return { pulledCount: 0 };
  }

  const { userId, deviceId } = await refreshSyncMetadata();
  if (userId === 'local_guest') {
    return { pulledCount: 0 };
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.user) {
    return { pulledCount: 0 };
  }

  store.setSyncState({ syncStatus: 'syncing', syncError: null });

  try {
    const result = await syncEngine.syncNow({
      userId: session.user.id,
      deviceId,
      isOnline,
    });
    const pendingCount = await syncEngine.getPendingOutboxCount();

    store.setSyncState({
      syncStatus: result.skipped ? 'offline' : 'synced',
      pendingCount,
      lastSyncedAt: result.nextCursor ?? store.lastSyncedAt,
      syncError: null,
    });
    return { pulledCount: result.pulledCount };
  } catch (err: unknown) {
    const pendingCount = await syncEngine.getPendingOutboxCount();
    store.setSyncState({
      syncStatus: 'error',
      pendingCount,
      syncError: err instanceof Error ? err.message : 'Đồng bộ thất bại.',
    });
    return { pulledCount: 0 };
  }
}

export function subscribeDesktopRealtimeSync(
  userId: string,
  deviceId: string,
  onSyncedPull: () => void,
): () => void {
  if (!supabase || !isSupabaseConfigured() || userId === 'local_guest') {
    return () => {};
  }

  const client = supabase;
  const channelPort: RealtimeChannelPort = {
    subscribe(onPing: (payload: RealtimePingPayload) => void) {
      const channel = client
        .channel(`sync:${userId}`)
        .on('broadcast', { event: 'sync-ping' }, (message) => {
          const payload = message.payload as Partial<RealtimePingPayload> | undefined;
          if (payload?.senderDeviceId) {
            onPing({
              senderDeviceId: payload.senderDeviceId,
              sentAt: payload.sentAt ?? new Date().toISOString(),
            });
          }
        })
        .subscribe();

      return () => {
        void client.removeChannel(channel);
      };
    },
  };

  return createRealtimeSyncListener(channelPort, deviceId, () => {
    void syncWithCloudNow().then(({ pulledCount }) => {
      if (pulledCount > 0) {
        onSyncedPull();
      }
    });
  });
}

export { syncEngine };
