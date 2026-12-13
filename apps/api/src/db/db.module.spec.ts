import { ConfigModule } from '@nestjs/config';
import { getDrizzleToken } from '@nestjs/drizzle';
import { Test } from '@nestjs/testing';
import type { Pool } from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildPoolConfig, DbModule } from './db.module.js';

const DATABASE_URL = 'postgresql://pg_user:pg_password@127.0.0.1:1/none';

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
});
