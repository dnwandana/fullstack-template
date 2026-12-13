import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { HealthIndicatorService } from '@nestjs/terminus';
import { Queue } from 'bullmq';
import { sql } from 'drizzle-orm';
import type { Database } from '../db/db.module.js';
import { TODOS_QUEUE } from '../queue/queue.constants.js';

// Terminus logs the details of a failed check. The fixed message replaces the
// error text, which can name the host or hold a credential.
const FAILURE_DATA = { message: 'unavailable' };

@Injectable()
export class DbHealthIndicator {
  constructor(
    private readonly indicators: HealthIndicatorService,
    @InjectDrizzle() private readonly db: Database,
  ) {}

  /** Runs `SELECT 1`. `attempt()` returns nothing, because terminus copies its value into the result. */
  isHealthy(key: string) {
    return this.indicators
      .check(key)
      .attempt(async () => {
        await this.db.execute(sql`select 1`);
      })
      .withFailureData(FAILURE_DATA)
      .withTimeout('1s');
  }
}

@Injectable()
export class RedisHealthIndicator {
  constructor(
    private readonly indicators: HealthIndicatorService,
    @InjectQueue(TODOS_QUEUE) private readonly queue: Queue,
  ) {}

  /** Sends PING on the connection of the queue. BullMQ 6 exposes the client on the backend, not on the queue. The default client is ioredis, so the cast adds `ping`. The timeout also covers a client that never connects. */
  isHealthy(key: string) {
    return this.indicators
      .check(key)
      .attempt(async () => {
        const client = (await this.queue.getBackend().client) as unknown as {
          ping(): Promise<unknown>;
        };
        await client.ping();
      })
      .withFailureData(FAILURE_DATA)
      .withTimeout('1s');
  }
}
