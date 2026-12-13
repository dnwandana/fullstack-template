import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { HealthController } from './health.controller.js';
import {
  DbHealthIndicator,
  RedisHealthIndicator,
} from './health.indicators.js';

// DbModule and a QueueModule profile come from the root module (AppModule or WorkerModule).
@Module({
  imports: [TerminusModule],
  controllers: [HealthController],
  providers: [DbHealthIndicator, RedisHealthIndicator],
})
export class HealthModule {}
