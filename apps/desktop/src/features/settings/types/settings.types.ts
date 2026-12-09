import type { ThemeMode } from '@/shared/types/common.types';

export interface SyncedStudySettings {
  scheduleTimes: string[];
  scheduleDays: number[];
  wordsPerSession: number;
  newWordsPerDay: number;
  maxIntervalDays: number;
  strictMode: boolean;
  ignoreVnDiacritics: boolean;
  autoPlayAudio: boolean;
}

export interface DeviceLocalPreferences {
  autostartWindows: boolean;
  alwaysOnTop: boolean;
  theme: ThemeMode;
  toggleWindowShortcut: string;
}

export interface CombinedDesktopSettings
  extends SyncedStudySettings,
    DeviceLocalPreferences {
  updatedAt: string;
}

export type SaveCombinedSettingsPayload = Omit<
  CombinedDesktopSettings,
  'updatedAt'
> & {
  applyCeilingToExisting?: boolean;
};

export interface SaveCombinedSettingsResult extends CombinedDesktopSettings {
  adjustedSrsCount: number;
}

export interface ExportBackupData {
  exportedAt: string;
  userId: string;
  settings: CombinedDesktopSettings;
  vocabularies: Record<string, unknown>[];
}
