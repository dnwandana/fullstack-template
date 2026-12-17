import { BullModule } from '@nestjs/bullmq';
import type { DynamicModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_JOB_OPTIONS,
  producerConnection,
  QueueModule,
  workerConnection,
} from './queue.module.js';

const REDIS_URL = 'redis://localhost:6379/1';

describe('DEFAULT_JOB_OPTIONS', () => {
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
  ])(
    '%s is global and registers only the connection',
    (_name, dynamicModule) => {
      expect(dynamicModule.module).toBe(QueueModule);
      expect(dynamicModule.global).toBe(true);
      expect(dynamicModule.exports).toContain(BullModule);
      // One import: BullModule.forRootAsync. TodosQueueModule registers the todos queue.
      expect(dynamicModule.imports).toHaveLength(1);
      const [root] = dynamicModule.imports as DynamicModule[];
      expect(root.module).toBe(BullModule);
      expect(root.global).toBe(true);
    },
  );
});

describe('QueueModule without REDIS_URL', () => {
  it('stops the start and names REDIS_URL', async () => {
    await expect(
      Test.createTestingModule({
        imports: [
          ConfigModule.forRoot({
            isGlobal: true,
            ignoreEnvFile: true,
            skipProcessEnv: true,
          }),
          QueueModule.forProducer(),
        ],
      }).compile(),
    ).rejects.toThrow('Configuration key "REDIS_URL" does not exist');
  });
});
