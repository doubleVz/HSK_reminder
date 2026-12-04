import type { ReactElement } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  BookOpen,
  Cloud,
  FileSpreadsheet,
  RefreshCw,
  Settings,
  Sparkles,
  UserCheck,
  WifiOff,
} from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import { useAppUpdater } from '@/features/updater';
import { ROUTES } from '@/shared/constants/routes';
import { useOnlineStatus } from '@/shared/hooks/useOnlineStatus';
import { cn } from '@/shared/lib/cn';
import { syncWithCloudNow, useSyncStore } from '@/shared/services/desktopSyncService';
import { formatTimeHHMM } from '@/shared/utils/dateUtils';

interface NavItem {
  to: string;
  label: string;
  icon: typeof BarChart3;
}

const NAV_ITEMS: NavItem[] = [
  { to: ROUTES.DASHBOARD, label: 'Tổng quan', icon: BarChart3 },
  { to: ROUTES.IMPORT, label: 'Kho từ & Import', icon: FileSpreadsheet },
  { to: ROUTES.SETTINGS, label: 'Cài đặt', icon: Settings },
  { to: ROUTES.AUTH, label: 'Tài khoản', icon: UserCheck },
];

export function MainLayout(): ReactElement {
  const queryClient = useQueryClient();
  const isOnline = useOnlineStatus();
  const { activeUserId, syncStatus, pendingCount, lastSyncedAt } = useSyncStore();
  const { availableUpdate, reopenDialog } = useAppUpdater();
  const isGuest = activeUserId === 'local_guest';

  const statusText = !isOnline
    ? pendingCount > 0
      ? `Offline (chờ ${pendingCount} mục)`
      : 'Offline'
    : syncStatus === 'syncing'
      ? 'Đang đồng bộ...'
      : isGuest
        ? 'Guest Mode (Local)'
        : pendingCount > 0
          ? `Đang chờ đồng bộ (${pendingCount} mục)`
          : lastSyncedAt
            ? `Đã đồng bộ ${formatTimeHHMM(new Date(lastSyncedAt))}`
            : 'Sẵn sàng đồng bộ';

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-background text-foreground">
      <aside className="flex w-60 shrink-0 flex-col border-r bg-card">
        <div className="flex h-14 items-center gap-2.5 border-b px-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <BookOpen className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-bold leading-none">HanziPop</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Ôn từ vựng tiếng Trung
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                  )
                }
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="space-y-2 border-t p-3">
          {availableUpdate && (
            <button
              type="button"
              onClick={reopenDialog}
              className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-primary/30 bg-primary/10 px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/15"
            >
              <span className="flex items-center gap-1.5 truncate">
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                Có bản mới v{availableUpdate.version}
              </span>
              <span className="shrink-0 underline">Cập nhật</span>
            </button>
          )}

          <div className="flex items-center justify-between gap-2 rounded-md bg-muted/60 px-2.5 py-2 text-xs text-muted-foreground">
            <div className="flex min-w-0 items-center gap-2">
              {!isOnline ? (
                <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              ) : (
                <Cloud className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              )}
              <span className="truncate" title={statusText}>
                {statusText}
              </span>
            </div>

            {!isGuest && isOnline && (
              <button
                type="button"
                onClick={() =>
                  void syncWithCloudNow().then(() =>
                    queryClient.invalidateQueries(),
                  )
                }
                disabled={syncStatus === 'syncing'}
                title="Đồng bộ ngay"
                className="cursor-pointer rounded p-0.5 hover:bg-accent hover:text-foreground disabled:opacity-50"
              >
                <RefreshCw
                  className={cn(
                    'h-3.5 w-3.5',
                    syncStatus === 'syncing' && 'animate-spin',
                  )}
                />
              </button>
            )}
          </div>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto p-6">
        <div className="mx-auto max-w-5xl">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
