import { getQueueToken } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from 'vitest';
import { TodoProcessor } from '../todos/todos.processor.js';
import { TODOS_QUEUE } from '../todos/todos.queue.js';

const QUEUE_OFF_LINE =
  'Queue off (QUEUE_ENABLED=false): the worker takes no jobs.';

describe('WorkerModule with QUEUE_ENABLED=false', () => {
  let moduleRef: TestingModule;
  let log: MockInstance;
  let queueOffLines = 0;

  beforeAll(async () => {
    log = vi.spyOn(Logger.prototype, 'log');
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('QUEUE_ENABLED', 'false');
    // pg opens no connection before the first query, so the test needs no database.
    vi.stubEnv(
      'DATABASE_URL',
      'postgresql://pg_user:pg_password@127.0.0.1:1/none',
    );
    vi.stubEnv('CORS_ALLOWED_ORIGINS', 'http://localhost:8080');
    vi.stubEnv('REDIS_URL', undefined);
    // configModule() reads process.env when worker.module.js loads, so import it after the stubs.
    const { WorkerModule } = await import('./worker.module.js');
    moduleRef = await Test.createTestingModule({
      imports: [WorkerModule],
    }).compile();
    await moduleRef.init();
    // Vitest 5 clears mock calls before each test, so count the lines here.
    queueOffLines = log.mock.calls.filter(
      ([message]) => message === QUEUE_OFF_LINE,
    ).length;
  }, 15_000);

  afterAll(async () => {
    await moduleRef?.close();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('registers no TodoProcessor', () => {
    expect(() => moduleRef.get(TodoProcessor, { strict: false })).toThrow();
  });

  it('registers no todos queue', () => {
    expect(() =>
      moduleRef.get(getQueueToken(TODOS_QUEUE), { strict: false }),
    ).toThrow();
  });

  it('writes the queue-off line once at start', () => {
    expect(queueOffLines).toBe(1);
  });
});
