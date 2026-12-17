import { Logger, Module, StandardSchemaValidationPipe } from '@nestjs/common';
import type { OnApplicationBootstrap } from '@nestjs/common';
import { ConditionalModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { loggerModule } from './common/logger.js';
import { configModule } from './config/env.js';
import type { Env } from './config/env.js';
import { DbModule } from './db/db.module.js';
import { HealthModule } from './health/health.module.js';
import { QueueModule } from './queue/queue.module.js';
import { TodosModule } from './todos/todos.module.js';

@Module({
  imports: [
    configModule(),
    loggerModule({ reuseHttpLogger: true }),
    DbModule,
    ConditionalModule.registerWhen(QueueModule.forProducer(), 'QUEUE_ENABLED'),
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
export class AppModule implements OnApplicationBootstrap {
  private readonly logger = new Logger(AppModule.name);

  constructor(private readonly config: ConfigService<Env, true>) {}

  /** Writes one line at start when QUEUE_ENABLED=false removes the queue. */
  onApplicationBootstrap(): void {
    if (!this.config.get('QUEUE_ENABLED', { infer: true })) {
      this.logger.log(
        'Queue off (QUEUE_ENABLED=false): the API adds no jobs and does not use Redis.',
      );
    }
  }
}
