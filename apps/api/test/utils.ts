import { getQueueToken } from '@nestjs/bullmq';
import type { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { Queue } from 'bullmq';
import { sql } from 'drizzle-orm';
import { configureApp } from '../src/configure-app.js';
import { isSqliteDatabase, type AppDatabase } from '../src/db/db.module.js';
import { todos } from '../src/db/schema.js';
import { todos as sqliteTodos } from '../src/db/schema.sqlite.js';
import { TODOS_QUEUE } from '../src/todos/todos.queue.js';

/** Builds the app as main.ts does (same options), with no port. Call app.close() in afterAll. */
export async function createTestApp(): Promise<NestExpressApplication> {
  // A dynamic import, after the test file has set its env: configModule() reads process.env
  // when app.module.js loads.
  const { AppModule } = await import('../src/app.module.js');
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({
    bufferLogs: true,
    bodyParser: false,
  });
  configureApp(app);
  await app.init();
  return app;
}

/** Empties the todos table, and the todos queue when the queue is on. Call it in beforeEach. */
export async function resetState(app: INestApplication): Promise<void> {
  const db = app.get<AppDatabase>(getDrizzleToken());
  if (isSqliteDatabase(db)) {
    // SQLite has no TRUNCATE.
    db.run(sql`delete from ${sqliteTodos}`);
  } else {
    await db.execute(sql`truncate table ${todos}`);
  }
  let queue: Queue | undefined;
  try {
    queue = app.get<Queue>(getQueueToken(TODOS_QUEUE), { strict: false });
  } catch {
    // QUEUE_ENABLED=false registers no queue, so there is no queue to empty.
  }
  await queue?.obliterate({ force: true });
}
