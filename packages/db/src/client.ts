import { isNull, type AnyColumn } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema/core.js';

export function createDbClient(databaseUrl: string, options?: { workerMode?: boolean }) {
  const sqlClient = options?.workerMode
    ? postgres(databaseUrl, {
        max: 1,
        idle_timeout: 5,
        connect_timeout: 10,
        prepare: false,
        fetch_types: false,
      })
    : postgres(databaseUrl, {
        max: 10,
        idle_timeout: 20,
        connect_timeout: 10,
      });
  const db = drizzle(sqlClient, { schema });
  return { db, sqlClient };
}

export type DbClient = ReturnType<typeof createDbClient>['db'];

/**
 * Default repository filter enforcing Smart Trash soft-delete isolation (ADR-009).
 */
export function activeOnly(deletedAtColumn: AnyColumn) {
  return isNull(deletedAtColumn);
}
