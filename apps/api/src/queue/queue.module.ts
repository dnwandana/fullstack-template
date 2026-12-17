import { BullModule } from '@nestjs/bullmq';
import { type DynamicModule, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ConnectionOptions, JobsOptions } from 'bullmq';
import type { Env } from '../config/env.js';

/** `attempts: 3` means 3 runs in total, not 3 retries. */
export const DEFAULT_JOB_OPTIONS: JobsOptions = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 1000 },
  removeOnComplete: 100,
  removeOnFail: 500,
};

/**
 * BullMQ advises `enableOfflineQueue: false` for a producer on an HTTP path. Without it,
 * `add()` waits for Redis and the request hangs.
 */
export function producerConnection(redisUrl: string): ConnectionOptions {
  return { url: redisUrl, enableOfflineQueue: false, maxRetriesPerRequest: 1 };
}

/** BullMQ sets `maxRetriesPerRequest: null` on its blocking connection itself. */
export function workerConnection(redisUrl: string): ConnectionOptions {
  return { url: redisUrl };
}

@Module({})
export class QueueModule {
  /** Registers the API side: `add()` fails at once when Redis is down. */
  static forProducer(): DynamicModule {
    return QueueModule.register(producerConnection);
  }

  /** Registers the worker side: a blocking connection that waits for Redis. */
  static forWorker(): DynamicModule {
    return QueueModule.register(workerConnection);
  }

  private static register(
    profile: (redisUrl: string) => ConnectionOptions,
  ): DynamicModule {
    return {
      module: QueueModule,
      global: true,
      imports: [
        BullModule.forRootAsync({
          inject: [ConfigService],
          useFactory: (config: ConfigService<Env, true>) => ({
            connection: profile(
              config.getOrThrow('REDIS_URL', { infer: true }),
            ),
          }),
        }),
      ],
      exports: [BullModule],
    };
  }
}
