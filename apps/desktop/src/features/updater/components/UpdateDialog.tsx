import type { ReactElement } from 'react';
import { ArrowDownToLine, RefreshCw, Sparkles } from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Dialog } from '@/shared/components/ui/dialog';
import { Progress } from '@/shared/components/ui/progress';
import { useAppUpdater, useAppUpdaterScheduler } from '../hooks/useAppUpdater';

function formatBytesToMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function UpdateDialog(): ReactElement {
  const {
    availableUpdate,
    status,
    downloadProgress,
    downloadedBytes,
    totalBytes,
    errorMessage,
    isDialogOpen,
    installUpdate,
    dismissDialog,
  } = useAppUpdater();

  const isDownloading = status === 'downloading';
  const isInstalling = status === 'installing';
  const isBusy = isDownloading || isInstalling;

  const progressText = isInstalling
    ? 'Đang cài đặt và khởi động lại ứng dụng...'
    : totalBytes && totalBytes > 0
      ? `Đang tải bản cập nhật (${downloadProgress ?? 0}%) — ${formatBytesToMb(downloadedBytes)} / ${formatBytesToMb(totalBytes)}`
      : `Đang tải bản cập nhật — ${formatBytesToMb(downloadedBytes)}`;

  return (
    <Dialog
      open={isDialogOpen && availableUpdate !== null}
      onClose={() => {
        if (!isBusy) {
          dismissDialog();
        }
      }}
      title={
        availableUpdate
          ? `Có phiên bản mới HanziPop v${availableUpdate.version}`
          : 'Cập nhật ứng dụng'
      }
      description="Dữ liệu học tập tại AppData cục bộ và đồng bộ đám mây được bảo toàn 100%."
      className="max-w-lg"
    >
      {availableUpdate && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">Hiện tại: v{availableUpdate.currentVersion}</Badge>
            <span className="text-xs text-muted-foreground">→</span>
            <Badge className="gap-1">
              <Sparkles className="h-3 w-3" />
              Mới: v{availableUpdate.version}
            </Badge>
            {availableUpdate.date && (
              <span className="ml-auto text-xs text-muted-foreground">
                {availableUpdate.date.slice(0, 10)}
              </span>
            )}
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Ghi chú phát hành (Release Notes)
            </p>
            <div className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-lg border bg-muted/40 p-3 text-sm leading-relaxed">
              {availableUpdate.body?.trim()
                ? availableUpdate.body
                : 'Cải thiện hiệu năng, độ ổn định và sửa lỗi.'}
            </div>
          </div>

          {isBusy && (
            <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
              <div className="flex items-center justify-between text-xs font-medium">
                <span>{progressText}</span>
                {downloadProgress !== null && <span>{downloadProgress}%</span>}
              </div>
              <Progress value={downloadProgress ?? 15} max={100} />
            </div>
          )}

          {errorMessage && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {errorMessage}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={dismissDialog}
              disabled={isBusy}
            >
              Để sau
            </Button>
            <Button
              type="button"
              onClick={() => void installUpdate()}
              disabled={isBusy}
            >
              {isBusy ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  Đang cập nhật...
                </>
              ) : (
                <>
                  <ArrowDownToLine className="h-4 w-4" />
                  Cập nhật ngay
                </>
              )}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

export function AppUpdaterHost(): ReactElement {
  useAppUpdaterScheduler();
  return <UpdateDialog />;
}
