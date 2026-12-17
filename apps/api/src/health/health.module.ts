import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { TodosQueueWhenEnabled } from '../todos/todos.queue-when-enabled.js';
import { HealthController } from './health.controller.js';
import {
  DbHealthIndicator,
  RedisHealthIndicator,
} from './health.indicators.js';

// DbModule and a QueueModule profile come from the root module (AppModule or WorkerModule).
// TodosQueueWhenEnabled is the one import from a feature. RedisHealthIndicator pings Redis
// through the connection of the todos queue. With QUEUE_ENABLED=false the queue is absent,
// and /ready reports redis: "disabled".
@Module({
  imports: [TerminusModule, TodosQueueWhenEnabled],
  controllers: [HealthController],
  providers: [DbHealthIndicator, RedisHealthIndicator],
})
export class HealthModule {}
