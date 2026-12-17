import { getQueueToken } from '@nestjs/bullmq';
import { getDrizzleToken } from '@nestjs/drizzle';
import { ConsoleLogger, Logger } from '@nestjs/common';
import { HealthCheckService, TerminusModule } from '@nestjs/terminus';
import { Test } from '@nestjs/testing';
import Database from 'better-sqlite3';
import type { SQL } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { SQLiteSyncDialect } from 'drizzle-orm/sqlite-core';
import type { Request, Response } from 'express';
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { TODOS_QUEUE } from '../todos/todos.queue.js';
import {
  HealthController,
  readyBodySchema,
  type ReadyBody,
} from './health.controller.js';
import {
  DbHealthIndicator,
  RedisHealthIndicator,
} from './health.indicators.js';

const never = () => new Promise<never>(() => undefined);

type Stubs = {
  execute?: () => Promise<unknown>;
  ping?: () => Promise<unknown>;
  client?: () => Promise<unknown>;
  /** Replaces the PostgreSQL stub, for example with a SQLite database. */
  db?: object;
  /** false: no queue provider, as with QUEUE_ENABLED=false. */
  queue?: boolean;
};

async function setup(stubs: Stubs = {}) {
  const db = {
    execute: vi.fn(stubs.execute ?? (() => Promise.resolve({ rows: [] }))),
  };
  const redis = { ping: vi.fn(stubs.ping ?? (() => Promise.resolve('PONG'))) };
  const queue = {
    getBackend: () => ({
      get client() {
        return stubs.client ? stubs.client() : Promise.resolve(redis);
      },
    }),
  };
  const moduleRef = await Test.createTestingModule({
    imports: [TerminusModule],
    controllers: [HealthController],
    providers: [
      DbHealthIndicator,
      RedisHealthIndicator,
      { provide: getDrizzleToken(), useValue: stubs.db ?? db },
      ...(stubs.queue === false
        ? []
        : [{ provide: getQueueToken(TODOS_QUEUE), useValue: queue }]),
    ],
  }).compile();
  const status = vi.fn().mockReturnThis();
  return {
    controller: moduleRef.get(HealthController),
    db,
    redis,
    status,
    req: { id: 'req-1' } as unknown as Request,
    res: { status } as unknown as Response,
  };
}

describe('HealthController', () => {
  it('answers /health without a dependency check', async () => {
    const t = await setup();
    expect(t.controller.health()).toEqual({ status: 'ok' });
    expect(t.db.execute).not.toHaveBeenCalled();
    expect(t.redis.ping).not.toHaveBeenCalled();
  });

  it('answers /ready 200 when PostgreSQL and Redis answer', async () => {
    const t = await setup();
    const body = await t.controller.ready(t.req, t.res);
    expect(t.status).toHaveBeenCalledWith(200);
    expect(body).toEqual({
      status: 'ok',
      details: { db: { status: 'up' }, redis: { status: 'up' } },
      requestId: 'req-1',
    });
    expect(readyBodySchema.parse(body)).toEqual(body);
    expect(t.db.execute).toHaveBeenCalledTimes(1);
    expect(t.redis.ping).toHaveBeenCalledTimes(1);
  });

  it('answers 503 with no error text when PostgreSQL fails', async () => {
    const t = await setup({
      execute: () =>
        Promise.reject(
          new Error('connect ECONNREFUSED db.internal:5432 password=hunter2'),
        ),
    });
    const body = await t.controller.ready(t.req, t.res);
    expect(t.status).toHaveBeenCalledWith(503);
    expect(body).toEqual({
      status: 'error',
      details: { db: { status: 'down' }, redis: { status: 'up' } },
      requestId: 'req-1',
    });
    expect(JSON.stringify(body)).not.toMatch(
      /ECONNREFUSED|db\.internal|hunter2/,
    );
  });

  it('never logs the error text of a failed check', async () => {
    const consoleError = vi
      .spyOn(ConsoleLogger.prototype, 'error')
      .mockImplementation(() => undefined);
    const loggerError = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    try {
      const t = await setup({
        execute: () =>
          Promise.reject(
            new Error('connect ECONNREFUSED db.internal:5432 password=hunter2'),
          ),
        ping: () =>
          Promise.reject(new Error('NOAUTH redis.internal secret=s3cret')),
      });
      await t.controller.ready(t.req, t.res);
      const logged = JSON.stringify([
        ...consoleError.mock.calls,
        ...loggerError.mock.calls,
      ]);
      expect(logged).not.toMatch(
        /ECONNREFUSED|db\.internal|hunter2|NOAUTH|redis\.internal|s3cret/,
      );
    } finally {
      consoleError.mockRestore();
      loggerError.mockRestore();
    }
  });

  it('reports Redis down within about 1 s when PING never answers', async () => {
    const t = await setup({ ping: never });
    const started = performance.now();
    const body = await t.controller.ready(t.req, t.res);
    expect(performance.now() - started).toBeLessThan(1500);
    expect(t.status).toHaveBeenCalledWith(503);
    expect(body).toEqual({
      status: 'error',
      details: { db: { status: 'up' }, redis: { status: 'down' } },
      requestId: 'req-1',
    });
  }, 5000);

  it('reports Redis down within about 1 s when the queue client never connects', async () => {
    const t = await setup({ client: never });
    const started = performance.now();
    const body = await t.controller.ready(t.req, t.res);
    expect(performance.now() - started).toBeLessThan(1500);
    expect(body.details.redis).toEqual({ status: 'down' });
  }, 5000);
});

describe('HealthController with SQLite or with the queue off', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('answers /ready 200 with redis "disabled" when there is no queue', async () => {
    const t = await setup({ queue: false });
    const check = vi.spyOn(HealthCheckService.prototype, 'check');
    const body = await t.controller.ready(t.req, t.res);
    expect(t.status).toHaveBeenCalledWith(200);
    expect(body).toEqual({
      status: 'ok',
      details: { db: { status: 'up' }, redis: { status: 'disabled' } },
      requestId: 'req-1',
    });
    expect(readyBodySchema.parse(body)).toEqual(body);
    // Only the db check goes through HealthCheckService.
    expect(check).toHaveBeenCalledTimes(1);
    expect(t.redis.ping).not.toHaveBeenCalled();
  });

  it('answers /ready 503 with redis "disabled" when the database fails and there is no queue', async () => {
    const t = await setup({
      queue: false,
      execute: () => Promise.reject(new Error('connect ECONNREFUSED')),
    });
    const body = await t.controller.ready(t.req, t.res);
    expect(t.status).toHaveBeenCalledWith(503);
    expect(body).toEqual({
      status: 'error',
      details: { db: { status: 'down' }, redis: { status: 'disabled' } },
      requestId: 'req-1',
    });
  });

  it('reads sqlite_master on a SQLite database', async () => {
    const sqlite = drizzle({ client: new Database(':memory:') });
    const get = vi.spyOn(sqlite, 'get');
    try {
      const t = await setup({ db: sqlite });
      const body = await t.controller.ready(t.req, t.res);
      expect(t.status).toHaveBeenCalledWith(200);
      expect(body.details.db).toEqual({ status: 'up' });
      expect(get).toHaveBeenCalledTimes(1);
      const query = new SQLiteSyncDialect().sqlToQuery(
        get.mock.calls[0]?.[0] as SQL,
      );
      expect(query.sql).toBe('select count(*) from sqlite_master');
      expect(t.db.execute).not.toHaveBeenCalled();
    } finally {
      sqlite.$client.close();
    }
  });

  it('answers 503 with no error text when the SQLite probe fails', async () => {
    const sqlite = drizzle({ client: new Database(':memory:') });
    vi.spyOn(sqlite, 'get').mockImplementation(() => {
      throw new Error(
        'SQLITE_NOTADB: file is not a database at /srv/secret.db',
      );
    });
    try {
      const t = await setup({ db: sqlite });
      const body = await t.controller.ready(t.req, t.res);
      expect(t.status).toHaveBeenCalledWith(503);
      expect(body.details.db).toEqual({ status: 'down' });
      expect(JSON.stringify(body)).not.toMatch(/SQLITE_NOTADB|secret\.db/);
    } finally {
      sqlite.$client.close();
    }
  });
});

describe('ReadyBody', () => {
  it('is the output type of readyBodySchema', () => {
    expectTypeOf<ReadyBody>().toEqualTypeOf<{
      status: 'ok' | 'error';
      details: {
        db: { status: 'up' | 'down' };
        redis: { status: 'up' | 'down' | 'disabled' };
      };
      requestId: string;
    }>();
  });
});
