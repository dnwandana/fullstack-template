import { getQueueToken } from '@nestjs/bullmq';
import { getDrizzleToken } from '@nestjs/drizzle';
import { ConsoleLogger, Logger } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { Test } from '@nestjs/testing';
import type { Request, Response } from 'express';
import { describe, expect, expectTypeOf, it, vi } from 'vitest';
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
      { provide: getDrizzleToken(), useValue: db },
      { provide: getQueueToken(TODOS_QUEUE), useValue: queue },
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

describe('ReadyBody', () => {
  it('is the output type of readyBodySchema', () => {
    expectTypeOf<ReadyBody>().toEqualTypeOf<{
      status: 'ok' | 'error';
      details: {
        db: { status: 'up' | 'down' };
        redis: { status: 'up' | 'down' };
      };
      requestId: string;
    }>();
  });
});
