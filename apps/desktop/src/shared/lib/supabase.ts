import type {
  SyncOutboxRecord,
  SyncPullResponse,
  SyncTransport,
} from '@hanzipop/core';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    supabaseUrl &&
      supabaseAnonKey &&
      !supabaseUrl.includes('your-project-id') &&
      !supabaseAnonKey.includes('your-anon-key'),
  );
}

export const supabase: SupabaseClient | null = isSupabaseConfigured()
  ? createClient(supabaseUrl as string, supabaseAnonKey as string, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  : null;

export const supabaseSyncTransport: SyncTransport = {
  async pushOutboxBatch(
    deviceId: string,
    batch: readonly SyncOutboxRecord[],
  ): Promise<number[]> {
    if (!supabase) {
      throw new Error('Supabase chưa được cấu hình.');
    }

    const { data, error } = await supabase.rpc('sync_push', {
      p_device_id: deviceId,
      p_batch: batch.map((item) => ({
        id: item.id,
        tableName: item.tableName,
        recordId: item.recordId,
        operation: item.operation,
        payloadJson: item.payloadJson,
      })),
    });

    if (error) {
      throw new Error(error.message);
    }

    return Array.isArray(data) ? data.map(Number) : [];
  },

  async pullChanges(
    lastPulledCursor: string | null,
    deviceId: string,
  ): Promise<SyncPullResponse> {
    if (!supabase) {
      throw new Error('Supabase chưa được cấu hình.');
    }

    const { data, error } = await supabase.rpc('sync_pull', {
      p_last_pulled_at: lastPulledCursor,
      p_device_id: deviceId,
    });

    if (error) {
      throw new Error(error.message);
    }

    return data as SyncPullResponse;
  },

  async broadcastSyncPing(
    userId: string,
    senderDeviceId: string,
  ): Promise<void> {
    if (!supabase) return;
    const channel = supabase.channel(`sync:${userId}`);
    await channel.send({
      type: 'broadcast',
      event: 'sync-ping',
      payload: {
        senderDeviceId,
        sentAt: new Date().toISOString(),
      },
    });
    await supabase.removeChannel(channel);
  },
};
