/**
 * Storage Port (Pure TypeScript Interface).
 * Platform shells (Desktop Tauri SQLite, Mobile expo-sqlite) implement this contract.
 */

export type SqlPrimitive = string | number | boolean | null;

export type SqlParams = readonly SqlPrimitive[];

export type SqlRow = Record<string, SqlPrimitive>;

export interface SqlStatement {
  sql: string;
  params?: SqlParams;
}

export interface ExecuteResult {
  rowsAffected: number;
  lastInsertRowId?: number;
}

export interface StorageAdapter {
  initializeSchema(statements: readonly string[]): Promise<void>;
  query<T extends SqlRow = SqlRow>(
    sql: string,
    params?: SqlParams,
  ): Promise<T[]>;
  execute(sql: string, params?: SqlParams): Promise<ExecuteResult>;
  executeBatch(statements: readonly SqlStatement[]): Promise<void>;
}
