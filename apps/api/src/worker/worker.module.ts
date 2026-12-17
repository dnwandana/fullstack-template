import { Logger, Module, type OnApplicationBootstrap } from '@nestjs/common';
import { ConditionalModule, ConfigService } from '@nestjs/config';
import { configModule, type Env } from '../config/env.js';
import { loggerModule } from '../common/logger.js';
import { DbModule } from '../db/db.module.js';
import { HealthModule } from '../health/health.module.js';
import { QueueModule } from '../queue/queue.module.js';
import { TodosWorkerModule } from './todos-worker.module.js';

// The worker serves /health and /ready only. Never import TodosModule or the throttler here.
@Module({
  // With QUEUE_ENABLED=false, the worker has no BullMQ connection and no processor.
  // It idles and its healthcheck stays green.
  imports: [
    configModule(),
    loggerModule({ reuseHttpLogger: false }),
    DbModule,
    ConditionalModule.registerWhen(QueueModule.forWorker(), 'QUEUE_ENABLED'),
    ConditionalModule.registerWhen(TodosWorkerModule, 'QUEUE_ENABLED'),
    HealthModule,
  ],
})
export class WorkerModule implements OnApplicationBootstrap {
  private readonly logger = new Logger(WorkerModule.name);

  constructor(private readonly config: ConfigService<Env, true>) {}

  onApplicationBootstrap(): void {
    if (!this.config.get('QUEUE_ENABLED', { infer: true })) {
      this.logger.log(
        'Queue off (QUEUE_ENABLED=false): the worker takes no jobs.',
      );
    }
  }
}
