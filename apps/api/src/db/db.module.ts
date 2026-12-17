import { ConfigService } from '@nestjs/config';
import type { DynamicModule } from '@nestjs/common';
import { DrizzleModule } from '@nestjs/drizzle';
import { is } from 'drizzle-orm';
import {
  drizzle as drizzleSqlite,
  type BetterSQLite3Database,
} from 'drizzle-orm/better-sqlite3';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';
import type { PoolConfig } from 'pg';
import type { Env } from '../config/env.js';
import { dialectOf, sqlitePath } from './dialect.js';
import { dbSchema } from './schema.js';
import { sqliteDbSchema } from './schema.sqlite.js';
import { openSqlite } from './sqlite.js';

export type PgDatabase = NodePgDatabase<typeof dbSchema>;
export type SqliteDatabase = BetterSQLite3Database<typeof sqliteDbSchema>;
export type AppDatabase = PgDatabase | SqliteDatabase;

/** Returns true for a SQLite database. It reads the object, so it needs no ConfigService. */
export function isSqliteDatabase(db: AppDatabase): db is SqliteDatabase {
  return is(db, BaseSQLiteDatabase);
}

export function buildPoolConfig(databaseUrl: string): PoolConfig {
  return {
    connectionString: databaseUrl,
    max: 10,
    connectionTimeoutMillis: 5000,
    statement_timeout: 10000,
  };
}

export const DbModule: DynamicModule = DrizzleModule.forRootAsync({
  inject: [ConfigService],
  useFactory: (config: ConfigService<Env, true>) => {
    const url = config.get('DATABASE_URL', { infer: true });
    if (dialectOf(url) === 'sqlite') {
      // create: false. A missing file stops the start, and no empty database opens.
      return {
        db: drizzleSqlite({
          client: openSqlite(sqlitePath(url), { create: false }),
          schema: sqliteDbSchema,
        }),
      };
    }
    return { drizzle, connection: buildPoolConfig(url), schema: dbSchema };
  },
});
