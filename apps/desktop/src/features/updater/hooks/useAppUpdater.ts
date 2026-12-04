import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { ROUTES } from '@/shared/constants/routes';
import { isTauriRuntime } from '@/shared/lib/tauri';
import {
  checkForAppUpdate,
  dismissAvailableUpdate,
  getCurrentAppVersion,
  installPendingAppUpdate,
  reopenAvailableUpdateDialog,
} from '../services/updaterService';
import { useUpdaterStore } from '../stores/updaterStore';

const INITIAL_CHECK_DELAY_MS = 10_000;
const PERIODIC_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

export function useAppUpdaterScheduler(): void {
  useEffect(() => {
    void getCurrentAppVersion();

    if (!isTauriRuntime()) {
      return;
    }

    const startupTimer = window.setTimeout(() => {
      void checkForAppUpdate({ manual: false });
    }, INITIAL_CHECK_DELAY_MS);

    const periodicTimer = window.setInterval(() => {
      void checkForAppUpdate({ manual: false });
    }, PERIODIC_CHECK_INTERVAL_MS);

    return () => {
      window.clearTimeout(startupTimer);
      window.clearInterval(periodicTimer);
    };
  }, []);
}

export function useAppUpdater() {
  const location = useLocation();
  const state = useUpdaterStore();

  const isReviewRoute = location.pathname === ROUTES.REVIEW;
  const isBusyUpdating =
    state.status === 'downloading' || state.status === 'installing';

  // Never interrupt active review sessions; dialog opens automatically once back on Dashboard/Settings.
  const isDialogOpen =
    Boolean(state.availableUpdate) &&
    (!state.dialogDismissed || isBusyUpdating) &&
    !isReviewRoute;

  return {
    ...state,
    isDialogOpen,
    checkNow: () => checkForAppUpdate({ manual: true }),
    installUpdate: installPendingAppUpdate,
    dismissDialog: dismissAvailableUpdate,
    reopenDialog: reopenAvailableUpdateDialog,
  };
}
