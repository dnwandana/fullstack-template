import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { configModule, type Env } from '../config/env.js';
import { buildLoggerParams } from '../common/logger.js';
import { DbModule } from '../db/db.module.js';
import { HealthModule } from '../health/health.module.js';
import { QueueModule } from '../queue/queue.module.js';
import { TodoProcessor } from './todo.processor.js';

// The worker serves /health and /ready only. Never import TodosModule or the throttler here.
@Module({
  imports: [
    configModule(),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        buildLoggerParams({
          NODE_ENV: config.get('NODE_ENV', { infer: true }),
          LOG_LEVEL: config.get('LOG_LEVEL', { infer: true }),
        }),
    }),
    DbModule,
    QueueModule.forWorker(),
    HealthModule,
  ],
  providers: [TodoProcessor],
})
export class WorkerModule {}
