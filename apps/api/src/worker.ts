import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { isEntryModule } from './common/entry.js';
import type { Env } from './config/env.js';
import { WorkerModule } from './worker/worker.module.js';

/** Boots the queue worker and its /health and /ready server on WORKER_PORT. */
export async function bootstrapWorker(): Promise<INestApplication> {
  const app = await NestFactory.create(WorkerModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  await app.listen(config.get('WORKER_PORT', { infer: true }));
  return app;
}

// The e2e test imports this file, so start only when Node runs it as the entry module.
if (isEntryModule(import.meta.url)) {
  await bootstrapWorker();
}
