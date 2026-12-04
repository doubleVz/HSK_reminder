import { useState, type FormEvent, type ReactElement } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/shared/components/ui/card';
import { Dialog } from '@/shared/components/ui/dialog';
import { Input } from '@/shared/components/ui/input';
import { isSupabaseConfigured } from '@/shared/lib/supabase';
import { syncWithCloudNow, useSyncStore } from '@/shared/services/desktopSyncService';
import {
  deleteAccountPermanently,
  sendPasswordReset,
  signInWithEmail,
  signOutAccount,
  signUpWithEmail,
} from '../services/authService';

type AuthMode = 'login' | 'register' | 'forgot';

export function AuthPage(): ReactElement {
  const queryClient = useQueryClient();
  const {
    activeUserId,
    activeEmail,
    syncStatus,
    pendingCount,
    lastSyncedAt,
    syncError,
  } = useSyncStore();

  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const isGuest = activeUserId === 'local_guest';
  const configured = isSupabaseConfigured();

  const handleSubmit = async (
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> => {
    event.preventDefault();
    setNotice(null);
    setErrorMsg(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        await signInWithEmail({ email, password });
        await queryClient.invalidateQueries();
        setNotice(
          'Đăng nhập thành công! Dữ liệu cục bộ đã được di trú và đồng bộ lên Cloud.',
        );
      } else if (mode === 'register') {
        const res = await signUpWithEmail({ email, password });
        await queryClient.invalidateQueries();
        setNotice(
          res.requiresEmailConfirmation
            ? 'Đã tạo tài khoản! Vui lòng kiểm tra email để xác nhận trước khi đăng nhập.'
            : 'Đăng ký & đồng bộ dữ liệu thành công!',
        );
      } else {
        await sendPasswordReset(email);
        setNotice('Đã gửi email khôi phục mật khẩu qua Supabase.');
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Thao tác thất bại.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDeleteAccount = async (
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> => {
    event.preventDefault();
    setDeleteError(null);
    setDeleting(true);

    try {
      await deleteAccountPermanently({
        email: confirmEmail,
        password: confirmPassword,
      });
      await queryClient.invalidateQueries();
      setDeleteDialogOpen(false);
      setConfirmEmail('');
      setConfirmPassword('');
      setNotice('Tài khoản và toàn bộ dữ liệu liên quan đã được xóa vĩnh viễn.');
    } catch (err: unknown) {
      setDeleteError(
        err instanceof Error ? err.message : 'Không thể xóa tài khoản.',
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Tài khoản & Đồng bộ Cloud
        </h1>
        <p className="text-sm text-muted-foreground">
          Học Offline mọi lúc với Local SQLite, đăng nhập Supabase để đồng bộ liền mạch Windows & Mobile.
        </p>
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserCheck className="h-4 w-4 text-primary" />
              Trạng thái tài khoản
            </CardTitle>
            <CardDescription>
              {isGuest
                ? 'Đang học ở chế độ Dùng thử (Guest Mode) — dữ liệu sẽ tự động chuyển sang tài khoản khi đăng nhập.'
                : `Đang đăng nhập: ${activeEmail ?? activeUserId}`}
            </CardDescription>
          </div>

          <Badge variant={isGuest ? 'secondary' : 'success'}>
            {isGuest ? 'Guest Mode (Local)' : 'Đã kết nối Cloud'}
          </Badge>
        </CardHeader>

        {!isGuest && (
          <CardContent className="space-y-4 border-t pt-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-muted-foreground">
                <p>
                  {lastSyncedAt
                    ? `Đồng bộ gần nhất: ${new Date(lastSyncedAt).toLocaleString('vi-VN')}`
                    : 'Chưa đồng bộ lần nào'}
                  {pendingCount > 0
                    ? ` • Đang chờ đẩy: ${pendingCount} thay đổi`
                    : ''}
                </p>
                {syncError ? (
                  <p className="mt-1 text-destructive">{syncError}</p>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={syncStatus === 'syncing'}
                  onClick={() =>
                    void syncWithCloudNow().then(() =>
                      queryClient.invalidateQueries(),
                    )
                  }
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`}
                  />
                  {syncStatus === 'syncing' ? 'Đang đồng bộ...' : 'Đồng bộ ngay'}
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    void signOutAccount().then(() =>
                      queryClient.invalidateQueries(),
                    )
                  }
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Đăng xuất
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3">
              <div className="space-y-0.5 text-xs">
                <p className="font-semibold text-destructive">
                  Khu vực nguy hiểm (Xóa tài khoản)
                </p>
                <p className="text-muted-foreground">
                  Xóa vĩnh viễn tài khoản và toàn bộ dữ liệu đồng bộ trên Cloud lẫn thiết bị này.
                </p>
              </div>

              <Button
                variant="destructive"
                size="sm"
                onClick={() => {
                  setDeleteError(null);
                  setConfirmEmail(activeEmail ?? '');
                  setConfirmPassword('');
                  setDeleteDialogOpen(true);
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Xóa vĩnh viễn tài khoản
              </Button>
            </div>
          </CardContent>
        )}
      </Card>

      {isGuest && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Cloud className="h-4 w-4 text-primary" />
              {mode === 'login'
                ? 'Đăng nhập tài khoản Supabase'
                : mode === 'register'
                  ? 'Đăng ký tài khoản mới'
                  : 'Khôi phục mật khẩu'}
            </CardTitle>
            <CardDescription>
              {configured
                ? 'Toàn bộ bộ từ và lịch sử học thử sẽ tự động được gộp vào tài khoản của bạn.'
                : 'Lưu ý: Chưa cấu hình VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY trong file .env. Ứng dụng vẫn hoạt động Offline hoàn toàn.'}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant={mode === 'login' ? 'default' : 'outline'}
                onClick={() => setMode('login')}
              >
                Đăng nhập
              </Button>
              <Button
                type="button"
                size="sm"
                variant={mode === 'register' ? 'default' : 'outline'}
                onClick={() => setMode('register')}
              >
                Đăng ký
              </Button>
              <Button
                type="button"
                size="sm"
                variant={mode === 'forgot' ? 'default' : 'outline'}
                onClick={() => setMode('forgot')}
              >
                Quên mật khẩu
              </Button>
            </div>

            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="max-w-md space-y-3"
            >
              <div className="space-y-1">
                <label className="block text-xs font-medium text-muted-foreground">
                  Email
                </label>
                <Input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                />
              </div>

              {mode !== 'forgot' && (
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-muted-foreground">
                    Mật khẩu
                  </label>
                  <Input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Tối thiểu 6 ký tự"
                  />
                </div>
              )}

              {notice && (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{notice}</span>
                </div>
              )}

              {errorMsg && (
                <p className="text-xs font-medium text-destructive">
                  {errorMsg}
                </p>
              )}

              <Button type="submit" disabled={submitting || !configured}>
                <ShieldCheck className="h-4 w-4" />
                {submitting
                  ? 'Đang xử lý...'
                  : mode === 'login'
                    ? 'Đăng nhập & Đồng bộ'
                    : mode === 'register'
                      ? 'Tạo tài khoản'
                      : 'Gửi email khôi phục'}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <Dialog
        open={deleteDialogOpen}
        onClose={() => {
          if (!deleting) setDeleteDialogOpen(false);
        }}
        title="Xác nhận xóa vĩnh viễn tài khoản"
        description="Hành động này không thể hoàn tác. Toàn bộ dữ liệu từ vựng và tiến độ SRS trên Cloud sẽ bị xóa."
        className="max-w-md"
      >
        <form
          onSubmit={(e) => void handleConfirmDeleteAccount(e)}
          className="space-y-4"
        >
          <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Vui lòng nhập lại đúng Email và Mật khẩu hiện tại để xác thực quyền sở hữu tài khoản.
            </span>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-muted-foreground">
              Email xác nhận
            </label>
            <Input
              type="email"
              required
              value={confirmEmail}
              onChange={(e) => setConfirmEmail(e.target.value)}
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-muted-foreground">
              Mật khẩu xác nhận
            </label>
            <Input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </div>

          {deleteError && (
            <p className="text-xs font-medium text-destructive">{deleteError}</p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              disabled={deleting}
              onClick={() => setDeleteDialogOpen(false)}
            >
              Hủy
            </Button>
            <Button type="submit" variant="destructive" disabled={deleting}>
              {deleting ? 'Đang xóa...' : 'Xác nhận xóa vĩnh viễn'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
