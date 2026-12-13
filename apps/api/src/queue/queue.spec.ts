import { BullModule } from '@nestjs/bullmq';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_JOB_OPTIONS,
  jobIdFor,
  TODO_CREATED_JOB,
  TODOS_QUEUE,
} from './queue.constants.js';
import {
  producerConnection,
  QueueModule,
  workerConnection,
} from './queue.module.js';

const REDIS_URL = 'redis://localhost:6379/1';
const TODO_ID = '0193f1c2-7d4e-7c3a-9f1b-2a6c5e8d4b10';

describe('queue constants', () => {
  it('names the queue and the job', () => {
    expect(TODOS_QUEUE).toBe('todos');
    expect(TODO_CREATED_JOB).toBe('todo.created');
  });

  it('builds a job id that BullMQ accepts', () => {
    const id = jobIdFor(TODO_ID);
    expect(id).toBe(`todo.created-${TODO_ID}`);
    expect(id).not.toContain(':');
    expect(Number.isInteger(Number(id))).toBe(false);
  });

  it('sets the default job options', () => {
    expect(DEFAULT_JOB_OPTIONS).toEqual({
      attempts: 3,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: 100,
      removeOnFail: 500,
    });
  });
});

describe('connection profiles', () => {
  it('makes the producer fail fast', () => {
    expect(producerConnection(REDIS_URL)).toEqual({
      url: REDIS_URL,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
    });
  });

  it('lets the worker connection block', () => {
    expect(workerConnection(REDIS_URL)).toEqual({ url: REDIS_URL });
  });
});

describe('QueueModule', () => {
  it.each([
    ['forProducer', QueueModule.forProducer()],
    ['forWorker', QueueModule.forWorker()],
  ])('%s is global and exports the queue', (_name, dynamicModule) => {
    expect(dynamicModule.module).toBe(QueueModule);
    expect(dynamicModule.global).toBe(true);
    expect(dynamicModule.exports).toContain(BullModule);
  });
});
