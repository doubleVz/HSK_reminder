import { useEffect, useState, type ReactElement } from 'react';
import Papa from 'papaparse';
import {
  Bell,
  CheckCircle2,
  Download,
  Monitor,
  Play,
  Plus,
  RefreshCw,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAppUpdater } from '@/features/updater';
import { Button } from '@/shared/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/shared/components/ui/card';
import { Input } from '@/shared/components/ui/input';
import { cn } from '@/shared/lib/cn';
import { isTauriRuntime } from '@/shared/lib/tauri';
import type { ThemeMode } from '@/shared/types/common.types';
import { applyThemeToDocument } from '@/shared/utils/themeUtils';
import { useSaveSettingsMutation, useSettingsQuery } from '../hooks/useSettings';
import {
  DEFAULT_COMBINED_SETTINGS,
  exportLocalBackup,
  triggerTestPopup,
} from '../services/settingsRepository';
import type { SaveCombinedSettingsPayload } from '../types/settings.types';

const WEEKDAYS = [
  { value: 1, label: 'T2' },
  { value: 2, label: 'T3' },
  { value: 3, label: 'T4' },
  { value: 4, label: 'T5' },
  { value: 5, label: 'T6' },
  { value: 6, label: 'T7' },
  { value: 7, label: 'CN' },
] as const;

const MAX_INTERVAL_PRESETS = [
  { value: 30, label: '30 ngày' },
  { value: 90, label: '90 ngày' },
  { value: 180, label: '180 ngày' },
  { value: 365, label: '365 ngày' },
  { value: 0, label: 'Không giới hạn' },
] as const;

const SHORTCUT_PRESETS = [
  { value: 'Ctrl+Shift+H', label: 'Ctrl+Shift+H' },
  { value: 'Alt+H', label: 'Alt+H' },
  { value: 'Ctrl+Alt+H', label: 'Ctrl+Alt+H' },
  { value: '', label: 'Tắt phím tắt' },
] as const;

function formatKeyboardShortcutEvent(
  event: React.KeyboardEvent<HTMLInputElement>,
): string | null {
  const modifierKeys = new Set(['Control', 'Shift', 'Alt', 'Meta']);
  if (modifierKeys.has(event.key)) {
    return null;
  }

  const parts: string[] = [];
  if (event.ctrlKey) parts.push('Ctrl');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');

  let mainKey = '';
  if (/^F([1-9]|1[0-2])$/i.test(event.key)) {
    mainKey = event.key.toUpperCase();
  } else if (event.code.startsWith('Key') && event.code.length === 4) {
    mainKey = event.code.slice(3).toUpperCase();
  } else if (event.code.startsWith('Digit') && event.code.length === 6) {
    mainKey = event.code.slice(5);
  } else if (event.code === 'Space') {
    mainKey = 'Space';
  } else if (event.key.length === 1 && /[a-z0-9]/i.test(event.key)) {
    mainKey = event.key.toUpperCase();
  }

  if (!mainKey) {
    return null;
  }
  if (parts.length === 0 && !mainKey.startsWith('F')) {
    return null;
  }

  return [...parts, mainKey].join('+');
}

function downloadFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function SettingsPage(): ReactElement {
  const { data: settings, isLoading } = useSettingsQuery();
  const saveMutation = useSaveSettingsMutation();
  const updater = useAppUpdater();

  const [form, setForm] = useState<SaveCombinedSettingsPayload>({
    scheduleTimes: DEFAULT_COMBINED_SETTINGS.scheduleTimes,
    scheduleDays: DEFAULT_COMBINED_SETTINGS.scheduleDays,
    wordsPerSession: DEFAULT_COMBINED_SETTINGS.wordsPerSession,
    newWordsPerDay: DEFAULT_COMBINED_SETTINGS.newWordsPerDay,
    maxIntervalDays: DEFAULT_COMBINED_SETTINGS.maxIntervalDays,
    strictMode: DEFAULT_COMBINED_SETTINGS.strictMode,
    ignoreVnDiacritics: DEFAULT_COMBINED_SETTINGS.ignoreVnDiacritics,
    autoPlayAudio: DEFAULT_COMBINED_SETTINGS.autoPlayAudio,
    autostartWindows: DEFAULT_COMBINED_SETTINGS.autostartWindows,
    alwaysOnTop: DEFAULT_COMBINED_SETTINGS.alwaysOnTop,
    theme: DEFAULT_COMBINED_SETTINGS.theme,
    toggleWindowShortcut: DEFAULT_COMBINED_SETTINGS.toggleWindowShortcut,
    applyCeilingToExisting: true,
  });

  const [newTimeInput, setNewTimeInput] = useState('10:00');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  useEffect(() => {
    if (settings) {
      setForm((prev) => ({
        scheduleTimes: settings.scheduleTimes,
        scheduleDays: settings.scheduleDays,
        wordsPerSession: settings.wordsPerSession,
        newWordsPerDay: settings.newWordsPerDay,
        maxIntervalDays: settings.maxIntervalDays,
        strictMode: settings.strictMode,
        ignoreVnDiacritics: settings.ignoreVnDiacritics,
        autoPlayAudio: settings.autoPlayAudio,
        autostartWindows: settings.autostartWindows,
        alwaysOnTop: settings.alwaysOnTop,
        theme: settings.theme,
        toggleWindowShortcut: settings.toggleWindowShortcut,
        applyCeilingToExisting: prev.applyCeilingToExisting ?? true,
      }));
    }
  }, [settings]);

  const handleAddTime = (): void => {
    const trimmed = newTimeInput.trim();
    if (!/^\d{2}:\d{2}$/.test(trimmed)) return;
    if (form.scheduleTimes.includes(trimmed)) return;
    setForm((prev) => ({
      ...prev,
      scheduleTimes: [...prev.scheduleTimes, trimmed].sort(),
    }));
  };

  const handleRemoveTime = (timeToRemove: string): void => {
    setForm((prev) => ({
      ...prev,
      scheduleTimes: prev.scheduleTimes.filter((t) => t !== timeToRemove),
    }));
  };

  const handleToggleDay = (day: number): void => {
    setForm((prev) => {
      const exists = prev.scheduleDays.includes(day);
      const nextDays = exists
        ? prev.scheduleDays.filter((d) => d !== day)
        : [...prev.scheduleDays, day].sort((a, b) => a - b);
      return { ...prev, scheduleDays: nextDays };
    });
  };

  const handleSave = async (): Promise<void> => {
    setSavedNotice(null);
    setErrorNotice(null);
    try {
      const result = await saveMutation.mutateAsync(form);
      if (result.adjustedSrsCount > 0) {
        setSavedNotice(
          `Đã lưu cấu hình. Đã áp dụng mức trần ${result.maxIntervalDays} ngày và cập nhật ${result.adjustedSrsCount} thẻ quay lại hàng đợi.`,
        );
      } else {
        setSavedNotice('Đã lưu cấu hình đồng bộ và thiết lập Windows cục bộ.');
      }
    } catch (err: unknown) {
      setErrorNotice(
        err instanceof Error ? err.message : 'Không thể lưu cài đặt.',
      );
    }
  };

  const handleExportBackup = async (format: 'json' | 'csv'): Promise<void> => {
    setErrorNotice(null);
    if (!isTauriRuntime()) {
      setErrorNotice('Chức năng xuất dữ liệu SQLite chỉ khả dụng trên desktop.');
      return;
    }

    try {
      const backup = await exportLocalBackup();
      const dateSuffix = new Date().toISOString().slice(0, 10);
      if (format === 'json') {
        downloadFile(
          JSON.stringify(backup, null, 2),
          `hanzipop_backup_${dateSuffix}.json`,
          'application/json;charset=utf-8;',
        );
      } else {
        const csv = Papa.unparse(backup.vocabularies);
        downloadFile(
          `\uFEFF${csv}`,
          `hanzipop_vocab_${dateSuffix}.csv`,
          'text/csv;charset=utf-8;',
        );
      }
    } catch (err: unknown) {
      setErrorNotice(
        err instanceof Error ? err.message : 'Không thể xuất dữ liệu sao lưu.',
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Cài đặt ứng dụng</h1>
          <p className="text-sm text-muted-foreground">
            Nhóm lịch & quy tắc học đồng bộ đa thiết bị; nhóm tích hợp Windows lưu cục bộ.
          </p>
        </div>

        <Button
          onClick={() => void handleSave()}
          disabled={isLoading || saveMutation.isPending}
        >
          {saveMutation.isPending ? 'Đang lưu...' : 'Lưu & Áp dụng'}
        </Button>
      </div>

      {savedNotice && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-sm text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {errorNotice && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">
          {errorNotice}
        </div>
      )}

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Bell className="h-4 w-4 text-primary" />
              Lịch khung giờ học (Đồng bộ đa thiết bị)
            </CardTitle>
            <CardDescription>
              Đúng giờ đã hẹn, Windows tự bật popup và Mobile gửi thông báo nhắc học.
            </CardDescription>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => void triggerTestPopup()}
            disabled={!isTauriRuntime()}
          >
            <Play className="h-3.5 w-3.5" />
            Thử nghiệm Popup ngay
          </Button>
        </CardHeader>

        <CardContent className="space-y-5">
          <div className="space-y-2.5">
            <label className="block text-xs font-medium text-muted-foreground">
              Các khung giờ trong ngày
            </label>
            <div className="flex flex-wrap gap-2">
              {form.scheduleTimes.map((time) => (
                <div
                  key={time}
                  className="inline-flex items-center gap-1.5 rounded-md border bg-muted/40 px-2.5 py-1 text-sm font-medium"
                >
                  <span>{time}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveTime(time)}
                    className="cursor-pointer text-muted-foreground hover:text-destructive"
                    title="Xóa khung giờ"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <Input
                type="time"
                value={newTimeInput}
                onChange={(e) => setNewTimeInput(e.target.value)}
                className="w-36"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddTime}
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm khung giờ
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-muted-foreground">
              Ngày hoạt động trong tuần
            </label>
            <div className="flex flex-wrap gap-2">
              {WEEKDAYS.map((day) => {
                const active = form.scheduleDays.includes(day.value);
                return (
                  <button
                    key={day.value}
                    type="button"
                    onClick={() => handleToggleDay(day.value)}
                    className={cn(
                      'h-9 w-11 cursor-pointer rounded-md border text-xs font-semibold transition-colors',
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-input bg-background text-muted-foreground hover:bg-accent',
                    )}
                  >
                    {day.label}
                  </button>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Sliders className="h-4 w-4 text-primary" />
            Quy tắc ôn tập (Đồng bộ đa thiết bị)
          </CardTitle>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium">Số từ mỗi phiên popup</span>
                <span className="font-semibold text-primary">
                  {form.wordsPerSession} từ
                </span>
              </div>
              <input
                type="range"
                min={3}
                max={30}
                value={form.wordsPerSession}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    wordsPerSession: Number(e.target.value),
                  }))
                }
                className="w-full accent-primary"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium">
                Giới hạn từ mới tối đa mỗi ngày
              </label>
              <Input
                type="number"
                min={0}
                max={200}
                value={form.newWordsPerDay}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    newWordsPerDay: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
              />
            </div>
          </div>

          <div className="space-y-3 border-t pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-medium">
                  Mức trần chu kỳ lặp tối đa (ngày)
                </p>
                <p className="text-xs text-muted-foreground">
                  Công thức SM-2 sẽ chặn `interval_days` không vượt quá mức trần này để từ đã thuộc vẫn quay lại hàng đợi định kỳ (`0` = không giới hạn).
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min={0}
                  max={3650}
                  value={form.maxIntervalDays}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      maxIntervalDays: Math.min(
                        3650,
                        Math.max(0, Number(e.target.value) || 0),
                      ),
                    }))
                  }
                  className="w-28"
                />
                <span className="text-xs text-muted-foreground">ngày</span>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {MAX_INTERVAL_PRESETS.map((preset) => (
                <Button
                  key={preset.value}
                  type="button"
                  size="sm"
                  variant={
                    form.maxIntervalDays === preset.value ? 'default' : 'outline'
                  }
                  onClick={() =>
                    setForm((prev) => ({ ...prev, maxIntervalDays: preset.value }))
                  }
                >
                  {preset.label}
                </Button>
              ))}
            </div>

            {form.maxIntervalDays > 0 && (
              <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={form.applyCeilingToExisting ?? true}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      applyCeilingToExisting: e.target.checked,
                    }))
                  }
                  className="mt-1"
                />
                <div>
                  <p className="font-medium">
                    Áp dụng mức trần cho toàn bộ từ hiện có ngay khi lưu
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Kéo các từ có chu kỳ vượt quá {form.maxIntervalDays} ngày quay lại hàng đợi dựa theo lần ôn gần nhất.
                  </p>
                </div>
              </label>
            )}
          </div>

          <div className="space-y-2.5 border-t pt-4 text-sm">
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={form.strictMode}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, strictMode: e.target.checked }))
                }
                className="mt-1"
              />
              <div>
                <p className="font-medium">Chế độ Nghiêm khắc (Strict Mode)</p>
                <p className="text-xs text-muted-foreground">
                  Ẩn nút Hoãn 10 phút trong phiên ôn tập.
                </p>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={form.ignoreVnDiacritics}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    ignoreVnDiacritics: e.target.checked,
                  }))
                }
                className="mt-1"
              />
              <div>
                <p className="font-medium">So khớp linh hoạt tiếng Việt (bỏ qua dấu)</p>
                <p className="text-xs text-muted-foreground">
                  Chấp nhận gõ không dấu (VD: &quot;hoc tap&quot; khớp &quot;học tập&quot;).
                </p>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={form.autoPlayAudio}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    autoPlayAudio: e.target.checked,
                  }))
                }
                className="mt-1"
              />
              <div>
                <p className="font-medium">Tự động đọc phát âm tiếng Trung</p>
                <p className="text-xs text-muted-foreground">
                  Tự động phát giọng đọc `zh-CN` ngay khi mở thẻ mới.
                </p>
              </div>
            </label>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Monitor className="h-4 w-4 text-primary" />
            Tùy chọn cục bộ trên Windows (Không đồng bộ)
          </CardTitle>
          <CardDescription>
            Lưu riêng trong bảng `device_preferences` trên máy tính này.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4 text-sm">
          <label className="flex cursor-pointer items-start gap-2.5">
            <input
              type="checkbox"
              checked={form.autostartWindows}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  autostartWindows: e.target.checked,
                }))
              }
              className="mt-1"
            />
            <div>
              <p className="font-medium">Khởi động cùng Windows (`--minimized`)</p>
              <p className="text-xs text-muted-foreground">
                Tự chạy ngầm ở System Tray khi bật máy tính.
              </p>
            </div>
          </label>

          <label className="flex cursor-pointer items-start gap-2.5">
            <input
              type="checkbox"
              checked={form.alwaysOnTop}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, alwaysOnTop: e.target.checked }))
              }
              className="mt-1"
            />
            <div>
              <p className="font-medium">Luôn hiển thị trên cùng khi đến giờ ôn</p>
              <p className="text-xs text-muted-foreground">
                Đảm bảo cửa sổ ôn tập nổi lên trên các cửa sổ đang làm việc.
              </p>
            </div>
          </label>

          <div className="space-y-2.5 border-t pt-3">
            <div>
              <p className="text-sm font-medium">
                Phím tắt ẩn / mở nhanh cửa sổ (Global Shortcut)
              </p>
              <p className="text-xs text-muted-foreground">
                Hoạt động trên toàn Windows ngay cả khi app đang ẩn dưới System Tray. Bấm vào ô dưới rồi nhấn tổ hợp phím muốn đặt.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={form.toggleWindowShortcut}
                readOnly
                placeholder="Bấm vào đây rồi nhấn tổ hợp phím (VD: Ctrl+Shift+H)"
                onKeyDown={(e) => {
                  e.preventDefault();
                  if (e.key === 'Backspace' || e.key === 'Delete' || e.key === 'Escape') {
                    setForm((prev) => ({ ...prev, toggleWindowShortcut: '' }));
                    return;
                  }
                  const captured = formatKeyboardShortcutEvent(e);
                  if (captured) {
                    setForm((prev) => ({ ...prev, toggleWindowShortcut: captured }));
                  }
                }}
                className="w-64 cursor-pointer font-mono text-xs"
              />
              {form.toggleWindowShortcut && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    setForm((prev) => ({ ...prev, toggleWindowShortcut: '' }))
                  }
                >
                  Xóa phím tắt
                </Button>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {SHORTCUT_PRESETS.map((preset) => (
                <Button
                  key={preset.label}
                  type="button"
                  size="sm"
                  variant={
                    form.toggleWindowShortcut === preset.value
                      ? 'default'
                      : 'outline'
                  }
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      toggleWindowShortcut: preset.value,
                    }))
                  }
                >
                  {preset.label}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 border-t pt-3">
            <label className="block text-xs font-medium text-muted-foreground">
              Chủ đề giao diện
            </label>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { value: 'system', label: 'Theo Windows' },
                  { value: 'light', label: 'Sáng (Light)' },
                  { value: 'dark', label: 'Tối (Dark)' },
                ] as const
              ).map((option) => (
                <Button
                  key={option.value}
                  type="button"
                  size="sm"
                  variant={form.theme === option.value ? 'default' : 'outline'}
                  onClick={() => {
                    const nextTheme: ThemeMode = option.value;
                    applyThemeToDocument(nextTheme);
                    setForm((prev) => ({ ...prev, theme: nextTheme }));
                  }}
                >
                  {option.label}
                </Button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Download className="h-4 w-4 text-primary" />
            Sao lưu & Xuất dữ liệu
          </CardTitle>
        </CardHeader>

        <CardContent className="flex flex-wrap gap-3">
          <Button
            variant="outline"
            onClick={() => void handleExportBackup('json')}
          >
            <Download className="h-4 w-4" />
            Xuất toàn bộ dữ liệu (.JSON)
          </Button>
          <Button
            variant="outline"
            onClick={() => void handleExportBackup('csv')}
          >
            <Download className="h-4 w-4" />
            Xuất kho từ vựng (.CSV)
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="h-4 w-4 text-primary" />
              Phiên bản & Cập nhật ứng dụng
            </CardTitle>
            <CardDescription>
              Phiên bản hiện tại: v{updater.currentVersion} — Dữ liệu tại %APPDATA% được bảo toàn khi nâng cấp.
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {updater.availableUpdate && (
              <Button
                type="button"
                size="sm"
                onClick={updater.reopenDialog}
              >
                Cập nhật v{updater.availableUpdate.version}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void updater.checkNow()}
              disabled={updater.status === 'checking' || updater.status === 'downloading'}
            >
              <RefreshCw
                className={cn(
                  'h-3.5 w-3.5',
                  updater.status === 'checking' && 'animate-spin',
                )}
              />
              {updater.status === 'checking'
                ? 'Đang kiểm tra...'
                : 'Kiểm tra cập nhật'}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="text-xs text-muted-foreground">
          {updater.status === 'available' && updater.availableUpdate ? (
            <p className="font-medium text-primary">
              Đã tìm thấy phiên bản mới v{updater.availableUpdate.version}.
            </p>
          ) : updater.status === 'up-to-date' ? (
            <p className="text-emerald-700 dark:text-emerald-400">
              Bạn đang sử dụng phiên bản mới nhất.
            </p>
          ) : updater.status === 'error' && updater.errorMessage ? (
            <p className="text-destructive">{updater.errorMessage}</p>
          ) : (
            <p>
              Ứng dụng tự động kiểm tra bản cập nhật mỗi 24 giờ qua kênh phát hành chính thức.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
