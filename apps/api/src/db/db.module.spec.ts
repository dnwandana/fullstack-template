import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConfigModule } from '@nestjs/config';
import { getDrizzleToken } from '@nestjs/drizzle';
import { Test } from '@nestjs/testing';
import { sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildPoolConfig,
  DbModule,
  isSqliteDatabase,
  type AppDatabase,
} from './db.module.js';
import { openSqlite } from './sqlite.js';

const DATABASE_URL = 'postgresql://pg_user:pg_password@127.0.0.1:1/none';

async function compileDbModule() {
  return Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
      DbModule,
    ],
  }).compile();
}

describe('buildPoolConfig', () => {
  it('bounds the pool, the connect wait, and each statement', () => {
    expect(buildPoolConfig(DATABASE_URL)).toEqual({
      connectionString: DATABASE_URL,
      max: 10,
      connectionTimeoutMillis: 5000,
      statement_timeout: 10000,
    });
  });
});

describe('DbModule', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('registers a Drizzle database on a pool with these options', async () => {
    vi.stubEnv('DATABASE_URL', DATABASE_URL);
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        DbModule,
      ],
    }).compile();

    // pg opens no connection before the first query, so the test needs no database.
    const db = moduleRef.get<{ $client: Pool }>(getDrizzleToken());
    expect(db.$client.options).toMatchObject(buildPoolConfig(DATABASE_URL));
    await moduleRef.close();
  });

  it('registers a PostgreSQL database that is not a SQLite database', async () => {
    vi.stubEnv('DATABASE_URL', DATABASE_URL);
    const moduleRef = await compileDbModule();

    expect(
      isSqliteDatabase(moduleRef.get<AppDatabase>(getDrizzleToken())),
    ).toBe(false);
    await moduleRef.close();
  });

  it('registers a SQLite database for a file: URL', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'db-module-'));
    const path = join(dir, 't.db');
    // The API opens with fileMustExist, so the test creates the file first.
    openSqlite(path, { create: true }).close();
    vi.stubEnv('DATABASE_URL', `file:${path}`);
    try {
      const moduleRef = await compileDbModule();
      const db = moduleRef.get<AppDatabase>(getDrizzleToken());

      expect(isSqliteDatabase(db)).toBe(true);
      if (!isSqliteDatabase(db)) throw new Error('Expected a SQLite database');
      expect(db.get(sql`select 1 as one`)).toEqual({ one: 1 });
      await moduleRef.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
