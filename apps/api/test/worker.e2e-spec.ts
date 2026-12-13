import { randomUUID } from 'node:crypto';
import { createServer, type AddressInfo } from 'node:net';
import { getQueueToken } from '@nestjs/bullmq';
import type { INestApplication } from '@nestjs/common';
import type { Queue } from 'bullmq';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  jobIdFor,
  TODO_CREATED_JOB,
  TODOS_QUEUE,
} from '../src/queue/queue.constants.js';
import { resetState } from './utils.js';

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return port;
}

describe('Worker (e2e)', () => {
  const previousPort = process.env.WORKER_PORT;
  let app: INestApplication;
  let port: number;

  beforeAll(async () => {
    port = await freePort();
    // configModule() reads process.env when WorkerModule loads, so set the port before the import.
    process.env.WORKER_PORT = String(port);
    const { bootstrapWorker } = await import('../src/worker.js');
    app = await bootstrapWorker();
    await resetState(app);
  });

  afterAll(async () => {
    await app?.close();
    if (previousPort === undefined) delete process.env.WORKER_PORT;
    else process.env.WORKER_PORT = previousPort;
  });

  it('serves /health on WORKER_PORT with X-Request-Id', async () => {
    const res = await request(`http://127.0.0.1:${port}`)
      .get('/health')
      .expect(200);

    expect(res.body).toEqual({ status: 'ok' });
    expect(res.headers['x-request-id']).toEqual(expect.any(String));
  });

  it('completes a todo.created job', async () => {
    const todoId = randomUUID();
    const queue = app.get<Queue>(getQueueToken(TODOS_QUEUE));

    const job = await queue.add(
      TODO_CREATED_JOB,
      { todoId },
      { jobId: jobIdFor(todoId) },
    );

    await vi.waitFor(
      async () => {
        expect(await job.isCompleted()).toBe(true);
      },
      { timeout: 10_000, interval: 100 },
    );
  }, 15_000);
});
