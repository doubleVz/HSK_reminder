import type {
  ExecuteResult,
  SqlParams,
  SqlRow,
  SqlStatement,
  StorageAdapter,
} from '@hanzipop/core';
import { invokeCommand } from '@/shared/lib/tauri';

export const desktopStorageAdapter: StorageAdapter = {
  async initializeSchema(statements: readonly string[]): Promise<void> {
    await invokeCommand<void>('db_initialize_schema', {
      statements: [...statements],
    });
  },

  async query<T extends SqlRow = SqlRow>(
    sql: string,
    params: SqlParams = [],
  ): Promise<T[]> {
    return invokeCommand<T[]>('db_query', {
      sql,
      params: [...params],
    });
  },

  async execute(sql: string, params: SqlParams = []): Promise<ExecuteResult> {
    return invokeCommand<ExecuteResult>('db_execute', {
      sql,
      params: [...params],
    });
  },

  async executeBatch(statements: readonly SqlStatement[]): Promise<void> {
    await invokeCommand<void>('db_execute_batch', {
      statements: statements.map((stmt) => ({
        sql: stmt.sql,
        params: stmt.params ? [...stmt.params] : [],
      })),
    });
  },
};
