import { create } from 'zustand';
import type { AvailableUpdateInfo, UpdaterStatus } from '../types/updater.types';

interface UpdaterStoreState {
  currentVersion: string;
  status: UpdaterStatus;
  availableUpdate: AvailableUpdateInfo | null;
  downloadProgress: number | null;
  downloadedBytes: number;
  totalBytes: number | null;
  lastCheckedAt: string | null;
  errorMessage: string | null;
  dialogDismissed: boolean;
  setCurrentVersion: (version: string) => void;
  setStatus: (status: UpdaterStatus) => void;
  setAvailableUpdate: (update: AvailableUpdateInfo | null) => void;
  setDownloadMetrics: (
    progress: number | null,
    downloadedBytes: number,
    totalBytes: number | null,
  ) => void;
  setLastCheckedAt: (iso: string) => void;
  setErrorMessage: (message: string | null) => void;
  setDialogDismissed: (dismissed: boolean) => void;
}

export const useUpdaterStore = create<UpdaterStoreState>((set) => ({
  currentVersion: '0.1.0',
  status: 'idle',
  availableUpdate: null,
  downloadProgress: null,
  downloadedBytes: 0,
  totalBytes: null,
  lastCheckedAt: null,
  errorMessage: null,
  dialogDismissed: false,
  setCurrentVersion: (currentVersion) => set({ currentVersion }),
  setStatus: (status) => set({ status }),
  setAvailableUpdate: (availableUpdate) => set({ availableUpdate }),
  setDownloadMetrics: (downloadProgress, downloadedBytes, totalBytes) =>
    set({ downloadProgress, downloadedBytes, totalBytes }),
  setLastCheckedAt: (lastCheckedAt) => set({ lastCheckedAt }),
  setErrorMessage: (errorMessage) => set({ errorMessage }),
  setDialogDismissed: (dialogDismissed) => set({ dialogDismissed }),
}));
