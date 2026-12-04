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
  CombinedDesktopSettings,
  SaveCombinedSettingsPayload,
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
        } satisfies CombinedDesktopSettings;
      }
      return saveCombinedSettings(payload);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['settings'] });
      void syncWithCloudNow();
    },
  });
}
