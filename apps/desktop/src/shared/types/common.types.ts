export type AppErrorCode =
  | 'DB_ERROR'
  | 'VALIDATION_ERROR'
  | 'AUTH_ERROR'
  | 'IO_ERROR'
  | 'UNKNOWN';

export interface AppError {
  code: AppErrorCode;
  message: string;
}

export type ThemeMode = 'light' | 'dark' | 'system';
