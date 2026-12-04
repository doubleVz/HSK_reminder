import { invoke } from '@tauri-apps/api/core';
import type { AppError, AppErrorCode } from '@/shared/types/common.types';

const VALID_ERROR_CODES: ReadonlySet<AppErrorCode> = new Set<AppErrorCode>([
  'DB_ERROR',
  'VALIDATION_ERROR',
  'AUTH_ERROR',
  'IO_ERROR',
  'UNKNOWN',
]);

export class TauriInvokeError extends Error {
  public readonly code: AppErrorCode;

  constructor(error: AppError) {
    super(error.message);
    this.name = 'TauriInvokeError';
    this.code = error.code;
  }
}

function isAppError(value: unknown): value is AppError {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.code === 'string' &&
    VALID_ERROR_CODES.has(candidate.code as AppErrorCode) &&
    typeof candidate.message === 'string'
  );
}

export function normalizeAppError(err: unknown): AppError {
  if (isAppError(err)) {
    return err;
  }
  if (err instanceof TauriInvokeError) {
    return { code: err.code, message: err.message };
  }
  if (err instanceof Error) {
    return { code: 'UNKNOWN', message: err.message };
  }
  if (typeof err === 'string') {
    return { code: 'UNKNOWN', message: err };
  }
  return {
    code: 'UNKNOWN',
    message: 'Đã xảy ra lỗi không xác định khi giao tiếp với hệ thống.',
  };
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function invokeCommand<T>(
  command: string,
  args?: Record<string, unknown>,
): Promise<T> {
  if (!isTauriRuntime()) {
    throw new TauriInvokeError({
      code: 'UNKNOWN',
      message: `Lệnh "${command}" chỉ khả dụng trong ứng dụng desktop HanziPop.`,
    });
  }

  try {
    return await invoke<T>(command, args);
  } catch (err: unknown) {
    throw new TauriInvokeError(normalizeAppError(err));
  }
}
