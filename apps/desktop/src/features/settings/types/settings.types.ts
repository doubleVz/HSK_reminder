import type { ThemeMode } from '@/shared/types/common.types';

export interface SyncedStudySettings {
  scheduleTimes: string[];
  scheduleDays: number[];
  wordsPerSession: number;
  newWordsPerDay: number;
  strictMode: boolean;
  ignoreVnDiacritics: boolean;
  autoPlayAudio: boolean;
}

export interface DeviceLocalPreferences {
  autostartWindows: boolean;
  alwaysOnTop: boolean;
  theme: ThemeMode;
}

export interface CombinedDesktopSettings
  extends SyncedStudySettings,
    DeviceLocalPreferences {
  updatedAt: string;
}

export type SaveCombinedSettingsPayload = Omit<
  CombinedDesktopSettings,
  'updatedAt'
>;

export interface ExportBackupData {
  exportedAt: string;
  userId: string;
  settings: CombinedDesktopSettings;
  vocabularies: Record<string, unknown>[];
}
