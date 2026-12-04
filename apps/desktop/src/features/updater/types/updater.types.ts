export type UpdaterStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'up-to-date'
  | 'downloading'
  | 'installing'
  | 'error';

export interface AvailableUpdateInfo {
  currentVersion: string;
  version: string;
  date?: string;
  body?: string;
}

export interface CheckUpdateOptions {
  manual?: boolean;
}
