import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { TodosQueueModule } from '../todos/todos.queue.js';
import { HealthController } from './health.controller.js';
import {
  DbHealthIndicator,
  RedisHealthIndicator,
} from './health.indicators.js';

// DbModule and a QueueModule profile come from the root module (AppModule or WorkerModule).
// TodosQueueModule is the one import from a feature: RedisHealthIndicator pings Redis
// through the connection of the todos queue.
@Module({
  imports: [TerminusModule, TodosQueueModule],
  controllers: [HealthController],
  providers: [DbHealthIndicator, RedisHealthIndicator],
})
export class HealthModule {}
