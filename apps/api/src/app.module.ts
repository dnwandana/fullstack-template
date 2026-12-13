import { Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { buildLoggerParams } from './common/logger.js';
import { configModule } from './config/env.js';
import type { Env } from './config/env.js';
import { DbModule } from './db/db.module.js';
import { HealthModule } from './health/health.module.js';
import { QueueModule } from './queue/queue.module.js';
import { TodosModule } from './todos/todos.module.js';

@Module({
  imports: [
    configModule(),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        ...buildLoggerParams({
          NODE_ENV: config.get('NODE_ENV', { infer: true }),
          LOG_LEVEL: config.get('LOG_LEVEL', { infer: true }),
        }),
        // configureApp mounts pino-http ahead of the body parser; nestjs-pino reuses its req.log.
        useExisting: true as const,
      }),
    }),
    DbModule,
    QueueModule.forProducer(),
    // The counters are in memory, per process, per IP, and per route.
    // A second API instance needs shared storage.
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        throttlers: [
          { ttl: 60_000, limit: config.get('RATE_LIMIT_MAX', { infer: true }) },
        ],
      }),
    }),
    HealthModule,
    TodosModule,
  ],
  // The pipe, the filter, and the guard are APP_* providers and not main.ts calls,
  // so the e2e app gets the same pipeline. Without the pipe, @Body({ schema }) validates nothing.
  providers: [
    { provide: APP_PIPE, useClass: StandardSchemaValidationPipe },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
    // useExisting lets a test replace the guard with .overrideProvider(ThrottlerGuard).
    ThrottlerGuard,
    { provide: APP_GUARD, useExisting: ThrottlerGuard },
  ],
})
export class AppModule {}
