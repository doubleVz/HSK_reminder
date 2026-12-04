import { getVersion } from '@tauri-apps/api/app';
import { relaunch } from '@tauri-apps/plugin-process';
import { check, type DownloadEvent, type Update } from '@tauri-apps/plugin-updater';
import { isTauriRuntime } from '@/shared/lib/tauri';
import { useUpdaterStore } from '../stores/updaterStore';
import type { AvailableUpdateInfo, CheckUpdateOptions } from '../types/updater.types';

let activeUpdateResource: Update | null = null;

function releasePendingResource(): void {
  const resource = activeUpdateResource;
  activeUpdateResource = null;
  if (resource) {
    void resource.close().catch(() => {
      // Resource may already be closed after install or release.
    });
  }
}

export async function getCurrentAppVersion(): Promise<string> {
  if (!isTauriRuntime()) {
    return '0.1.0-web';
  }
  try {
    const version = await getVersion();
    useUpdaterStore.getState().setCurrentVersion(version);
    return version;
  } catch {
    return useUpdaterStore.getState().currentVersion;
  }
}

export async function checkForAppUpdate(
  options: CheckUpdateOptions = {},
): Promise<AvailableUpdateInfo | null> {
  const store = useUpdaterStore.getState();

  if (store.status === 'checking' || store.status === 'downloading' || store.status === 'installing') {
    return store.availableUpdate;
  }

  if (!isTauriRuntime()) {
    store.setLastCheckedAt(new Date().toISOString());
    if (options.manual) {
      store.setStatus('error');
      store.setErrorMessage(
        'Kiểm tra cập nhật tự động chỉ khả dụng trên ứng dụng Windows desktop.',
      );
    } else {
      store.setStatus('up-to-date');
      store.setErrorMessage(null);
    }
    return null;
  }

  store.setStatus('checking');
  store.setErrorMessage(null);

  try {
    const update = await check();
    store.setLastCheckedAt(new Date().toISOString());

    if (!update) {
      releasePendingResource();
      store.setAvailableUpdate(null);
      store.setStatus('up-to-date');
      return null;
    }

    releasePendingResource();
    activeUpdateResource = update;

    const info: AvailableUpdateInfo = {
      currentVersion: update.currentVersion,
      version: update.version,
      date: update.date,
      body: update.body,
    };

    store.setCurrentVersion(update.currentVersion);
    store.setAvailableUpdate(info);
    store.setDialogDismissed(false);
    store.setStatus('available');
    return info;
  } catch (err: unknown) {
    if (options.manual) {
      const message =
        err instanceof Error
          ? err.message
          : 'Không thể kết nối máy chủ cập nhật. Vui lòng thử lại sau.';
      store.setStatus('error');
      store.setErrorMessage(message);
    } else {
      // Fail quietly during background checks so offline/unconfigured endpoints never disrupt study.
      store.setStatus(store.availableUpdate ? 'available' : 'idle');
      store.setErrorMessage(null);
    }
    return null;
  }
}

export async function installPendingAppUpdate(): Promise<void> {
  const store = useUpdaterStore.getState();
  const pending = activeUpdateResource;

  if (!pending) {
    store.setStatus('error');
    store.setErrorMessage('Không tìm thấy gói cập nhật sẵn sàng để cài đặt.');
    return;
  }

  store.setStatus('downloading');
  store.setErrorMessage(null);
  store.setDownloadMetrics(0, 0, null);

  let downloaded = 0;
  let contentLength: number | null = null;

  try {
    await pending.downloadAndInstall((event: DownloadEvent) => {
      if (event.event === 'Started') {
        contentLength = event.data.contentLength ?? null;
        useUpdaterStore.getState().setDownloadMetrics(0, 0, contentLength);
      } else if (event.event === 'Progress') {
        downloaded += event.data.chunkLength;
        const pct =
          contentLength && contentLength > 0
            ? Math.min(99, Math.round((downloaded / contentLength) * 100))
            : null;
        useUpdaterStore
          .getState()
          .setDownloadMetrics(pct, downloaded, contentLength);
      } else if (event.event === 'Finished') {
        useUpdaterStore.getState().setStatus('installing');
        useUpdaterStore
          .getState()
          .setDownloadMetrics(100, downloaded, contentLength);
      }
    });

    activeUpdateResource = null;
    await relaunch();
  } catch (err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : 'Tải hoặc cài đặt bản cập nhật thất bại.';
    useUpdaterStore.getState().setStatus('error');
    useUpdaterStore.getState().setErrorMessage(message);
  }
}

export function dismissAvailableUpdate(): void {
  useUpdaterStore.getState().setDialogDismissed(true);
}

export function reopenAvailableUpdateDialog(): void {
  const store = useUpdaterStore.getState();
  if (store.availableUpdate) {
    store.setDialogDismissed(false);
  }
}
