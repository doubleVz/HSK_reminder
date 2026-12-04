import { useEffect, type ReactElement } from 'react';
import { UNIFIED_SCHEMA_STATEMENTS } from '@hanzipop/core';
import { useQueryClient } from '@tanstack/react-query';
import { HashRouter, useNavigate } from 'react-router-dom';
import { initializeDesktopAuthAndSync } from '@/features/auth';
import { useSettingsQuery } from '@/features/settings';
import { AppUpdaterHost } from '@/features/updater';
import { desktopStorageAdapter } from '@/shared/adapters/desktopStorageAdapter';
import { ROUTES } from '@/shared/constants/routes';
import { useTauriEvent } from '@/shared/hooks/useTauriEvent';
import { isTauriRuntime } from '@/shared/lib/tauri';
import {
  subscribeDesktopRealtimeSync,
  syncWithCloudNow,
  useSyncStore,
} from '@/shared/services/desktopSyncService';
import { applyThemeToDocument } from '@/shared/utils/themeUtils';
import { AppProviders } from './providers';
import { AppRouter } from './router';

interface TrayNavigatePayload {
  route: string;
}

function AppBootstrap(): null {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: settings } = useSettingsQuery();
  const activeUserId = useSyncStore((s) => s.activeUserId);
  const deviceId = useSyncStore((s) => s.deviceId);

  useEffect(() => {
    const boot = async (): Promise<void> => {
      if (isTauriRuntime()) {
        await desktopStorageAdapter.initializeSchema(UNIFIED_SCHEMA_STATEMENTS);
      }
      await initializeDesktopAuthAndSync();
    };

    void boot().catch((err: unknown) => {
      console.error('Lỗi khởi tạo ứng dụng:', err);
    });

    const handleOnline = (): void => {
      void syncWithCloudNow().then(({ pulledCount }) => {
        if (pulledCount > 0) {
          void queryClient.invalidateQueries();
        }
      });
    };

    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [queryClient]);

  useEffect(() => {
    return subscribeDesktopRealtimeSync(activeUserId, deviceId, () => {
      void queryClient.invalidateQueries();
    });
  }, [activeUserId, deviceId, queryClient]);

  useEffect(() => {
    if (!settings) return;
    applyThemeToDocument(settings.theme);

    if (settings.theme !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (): void => applyThemeToDocument('system');
    media.addEventListener('change', handleChange);
    return () => media.removeEventListener('change', handleChange);
  }, [settings]);

  useTauriEvent<TrayNavigatePayload>('tray:navigate', (payload) => {
    if (payload.route) {
      navigate(payload.route);
    }
  });

  useTauriEvent<unknown>('scheduler:trigger-review', () => {
    navigate(ROUTES.REVIEW);
  });

  return null;
}

export function App(): ReactElement {
  return (
    <AppProviders>
      <HashRouter>
        <AppBootstrap />
        <AppUpdaterHost />
        <AppRouter />
      </HashRouter>
    </AppProviders>
  );
}
