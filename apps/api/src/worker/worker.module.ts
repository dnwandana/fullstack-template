import { Module } from '@nestjs/common';
import { configModule } from '../config/env.js';
import { loggerModule } from '../common/logger.js';
import { DbModule } from '../db/db.module.js';
import { HealthModule } from '../health/health.module.js';
import { QueueModule } from '../queue/queue.module.js';
import { TodoProcessor } from '../todos/todos.processor.js';
import { TodosQueueModule } from '../todos/todos.queue.js';

// The worker serves /health and /ready only. Never import TodosModule or the throttler here.
@Module({
  imports: [
    configModule(),
    loggerModule({ reuseHttpLogger: false }),
    DbModule,
    QueueModule.forWorker(),
    TodosQueueModule,
    HealthModule,
  ],
  providers: [TodoProcessor],
})
export class WorkerModule {}
