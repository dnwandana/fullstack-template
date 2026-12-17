import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Optional } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { HealthIndicatorService } from '@nestjs/terminus';
import { Queue } from 'bullmq';
import { sql } from 'drizzle-orm';
import { isSqliteDatabase, type AppDatabase } from '../db/db.module.js';
import { TODOS_QUEUE } from '../todos/todos.queue.js';

// Terminus logs the details of a failed check. The fixed message replaces the
// error text, which can name the host or hold a credential.
const FAILURE_DATA = { message: 'unavailable' };

@Injectable()
export class DbHealthIndicator {
  constructor(
    private readonly indicators: HealthIndicatorService,
    @InjectDrizzle() private readonly db: AppDatabase,
  ) {}

  /** Runs `select count(*) from sqlite_master` on SQLite and `select 1` on PostgreSQL. `attempt()` returns nothing, because terminus copies its value into the result. */
  isHealthy(key: string) {
    return this.indicators
      .check(key)
      .attempt(async () => {
        if (isSqliteDatabase(this.db)) {
          // `select 1` reads no page of the file. This query reads the schema page,
          // so it fails on a file that is not a database or that the process cannot read.
          // better-sqlite3 is synchronous, so withTimeout cannot stop it. On a locked file
          // the busy timeout (5 s) blocks the event loop. WAL mode makes this rare.
          this.db.get(sql`select count(*) from sqlite_master`);
        } else {
          await this.db.execute(sql`select 1`);
        }
      })
      .withFailureData(FAILURE_DATA)
      .withTimeout('1s');
  }
}

@Injectable()
export class RedisHealthIndicator {
  constructor(
    private readonly indicators: HealthIndicatorService,
    @Optional()
    @InjectQueue(TODOS_QUEUE)
    private readonly queue?: Queue,
  ) {}

  /** Returns false when QUEUE_ENABLED=false removed the todos queue. */
  get enabled(): boolean {
    return this.queue !== undefined;
  }

  /** Sends PING on the connection of the queue. BullMQ 6 exposes the client on the backend, not on the queue. The default client is ioredis, so the cast adds `ping`. The timeout also covers a client that never connects. */
  isHealthy(key: string) {
    return this.indicators
      .check(key)
      .attempt(async () => {
        if (this.queue === undefined) {
          throw new Error('The todos queue is off.');
        }
        const client = (await this.queue.getBackend().client) as unknown as {
          ping(): Promise<unknown>;
        };
        await client.ping();
      })
      .withFailureData(FAILURE_DATA)
      .withTimeout('1s');
  }
}
