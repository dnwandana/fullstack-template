import { getQueueToken } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TODOS_QUEUE } from './todos/todos.queue.js';

const QUEUE_OFF_LINE =
  'Queue off (QUEUE_ENABLED=false): the API adds no jobs and does not use Redis.';

describe('AppModule with QUEUE_ENABLED=false', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('registers no todos queue and writes the queue-off line once', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('QUEUE_ENABLED', 'false');
    vi.stubEnv('REDIS_URL', undefined);
    // pg opens no connection before the first query, so the test needs no database.
    vi.stubEnv(
      'DATABASE_URL',
      'postgresql://pg_user:pg_password@127.0.0.1:1/none',
    );
    vi.stubEnv('CORS_ALLOWED_ORIGINS', 'http://localhost:8080');
    const log = vi
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
    // A dynamic import after the stubs: configModule() and registerWhen read process.env
    // when app.module.js loads.
    const { AppModule } = await import('./app.module.js');

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    await moduleRef.init();
    try {
      expect(() =>
        moduleRef.get(getQueueToken(TODOS_QUEUE), { strict: false }),
      ).toThrow();
      expect(
        log.mock.calls.filter(([message]) => message === QUEUE_OFF_LINE),
      ).toHaveLength(1);
    } finally {
      await moduleRef.close();
    }
  });
});
