import { desktopStorageAdapter } from '@/shared/adapters/desktopStorageAdapter';
import { isSupabaseConfigured, supabase } from '@/shared/lib/supabase';
import { isTauriRuntime } from '@/shared/lib/tauri';
import {
  refreshSyncMetadata,
  syncEngine,
  syncWithCloudNow,
  useSyncStore,
} from '@/shared/services/desktopSyncService';
import type { AuthCredentials } from '../types/auth.types';

export async function initializeDesktopAuthAndSync(): Promise<void> {
  const { userId } = await refreshSyncMetadata();

  if (!isSupabaseConfigured() || !supabase) {
    return;
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (session?.user) {
    if (isTauriRuntime() && userId !== session.user.id) {
      await syncEngine.migrateGuestUserToAccount(session.user.id);
    }

    useSyncStore
      .getState()
      .setIdentity(session.user.id, session.user.email ?? null);

    if (typeof navigator === 'undefined' || navigator.onLine) {
      await syncWithCloudNow();
    } else {
      useSyncStore.getState().setSyncState({ syncStatus: 'offline' });
    }
  }
}

export async function signInWithEmail(
  credentials: AuthCredentials,
): Promise<void> {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error(
      'Chưa cấu hình VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY. Hiện ứng dụng đang hoạt động ở chế độ Local-First.',
    );
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: credentials.email.trim(),
    password: credentials.password,
  });

  if (error || !data.user) {
    throw new Error(error?.message ?? 'Đăng nhập thất bại.');
  }

  if (isTauriRuntime()) {
    await syncEngine.migrateGuestUserToAccount(data.user.id);
  }

  useSyncStore
    .getState()
    .setIdentity(data.user.id, data.user.email ?? credentials.email.trim());

  await syncWithCloudNow();
}

export async function signUpWithEmail(
  credentials: AuthCredentials,
): Promise<{ requiresEmailConfirmation: boolean }> {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error(
      'Chưa cấu hình VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY.',
    );
  }

  const { data, error } = await supabase.auth.signUp({
    email: credentials.email.trim(),
    password: credentials.password,
  });

  if (error) {
    throw new Error(error.message);
  }

  if (data.session?.user) {
    if (isTauriRuntime()) {
      await syncEngine.migrateGuestUserToAccount(data.session.user.id);
    }
    useSyncStore
      .getState()
      .setIdentity(
        data.session.user.id,
        data.session.user.email ?? credentials.email.trim(),
      );
    await syncWithCloudNow();
    return { requiresEmailConfirmation: false };
  }

  return { requiresEmailConfirmation: true };
}

export async function sendPasswordReset(email: string): Promise<void> {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error(
      'Chưa cấu hình VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY.',
    );
  }

  const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
  if (error) {
    throw new Error(error.message);
  }
}

export async function signOutAccount(): Promise<void> {
  if (supabase) {
    await supabase.auth.signOut();
  }

  if (isTauriRuntime()) {
    await desktopStorageAdapter.execute(
      `INSERT INTO device_preferences (key, value) VALUES ('active_user_id', 'local_guest')
       ON CONFLICT(key) DO UPDATE SET value = 'local_guest'`,
    );
  }

  const store = useSyncStore.getState();
  store.setIdentity('local_guest', null);
  store.setSyncState({
    syncStatus: 'idle',
    syncError: null,
  });
  await refreshSyncMetadata();
}

export async function deleteAccountPermanently(
  confirmation: AuthCredentials,
): Promise<void> {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error('Chưa cấu hình Supabase để xóa tài khoản Cloud.');
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user) {
    throw new Error('Không tìm thấy phiên đăng nhập hiện tại.');
  }

  // Re-authenticate before permanent deletion (App Store Guideline 5.1.1(v))
  const { data: reauthData, error: reauthError } =
    await supabase.auth.signInWithPassword({
      email: confirmation.email.trim(),
      password: confirmation.password,
    });

  if (reauthError || !reauthData.user || reauthData.user.id !== session.user.id) {
    throw new Error('Email hoặc mật khẩu xác nhận không chính xác.');
  }

  const { error: fnError } = await supabase.functions.invoke('delete-account', {
    method: 'POST',
  });

  if (fnError) {
    throw new Error(fnError.message || 'Không thể xóa tài khoản trên máy chủ.');
  }

  const deletedUserId = session.user.id;
  await supabase.auth.signOut();

  if (isTauriRuntime()) {
    const nowIso = new Date().toISOString();
    await desktopStorageAdapter.executeBatch([
      { sql: 'DELETE FROM review_logs WHERE user_id = ?', params: [deletedUserId] },
      { sql: 'DELETE FROM srs_progress WHERE user_id = ?', params: [deletedUserId] },
      { sql: 'DELETE FROM vocabularies WHERE user_id = ?', params: [deletedUserId] },
      { sql: 'DELETE FROM decks WHERE user_id = ?', params: [deletedUserId] },
      { sql: 'DELETE FROM user_settings WHERE user_id = ?', params: [deletedUserId] },
      { sql: 'DELETE FROM sync_outbox' },
      { sql: "DELETE FROM device_preferences WHERE key = 'last_pulled_cursor'" },
      {
        sql: `INSERT INTO device_preferences (key, value) VALUES ('active_user_id', 'local_guest')
              ON CONFLICT(key) DO UPDATE SET value = 'local_guest'`,
      },
      {
        sql: `INSERT OR IGNORE INTO user_settings (user_id, updated_at) VALUES ('local_guest', ?)`,
        params: [nowIso],
      },
    ]);
  }

  const store = useSyncStore.getState();
  store.setIdentity('local_guest', null);
  store.setSyncState({
    syncStatus: 'idle',
    pendingCount: 0,
    lastSyncedAt: null,
    syncError: null,
  });
}
