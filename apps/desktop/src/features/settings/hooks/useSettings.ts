import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isTauriRuntime } from '@/shared/lib/tauri';
import { syncWithCloudNow } from '@/shared/services/desktopSyncService';
import { applyThemeToDocument } from '@/shared/utils/themeUtils';
import {
  DEFAULT_COMBINED_SETTINGS,
  loadCombinedSettings,
  saveCombinedSettings,
} from '../services/settingsRepository';
import type {
  SaveCombinedSettingsPayload,
  SaveCombinedSettingsResult,
} from '../types/settings.types';

export function useSettingsQuery() {
  return useQuery({
    queryKey: ['settings'],
    queryFn: async () => {
      if (!isTauriRuntime()) {
        return DEFAULT_COMBINED_SETTINGS;
      }
      const settings = await loadCombinedSettings();
      applyThemeToDocument(settings.theme);
      return settings;
    },
  });
}

export function useSaveSettingsMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: SaveCombinedSettingsPayload) => {
      applyThemeToDocument(payload.theme);
      if (!isTauriRuntime()) {
        return {
          ...payload,
          updatedAt: new Date().toISOString(),
          adjustedSrsCount: 0,
        } satisfies SaveCombinedSettingsResult;
      }
      return saveCombinedSettings(payload);
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['settings'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['review'] }),
        queryClient.invalidateQueries({ queryKey: ['vocab'] }),
      ]);
      void syncWithCloudNow();
    },
  });
}
