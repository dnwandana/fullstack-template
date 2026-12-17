import pg from 'pg';
import { envSchema } from '../src/config/env.js';
import { dialectOf } from '../src/db/dialect.js';
import { runMigrations } from '../src/migrate.js';
import { readTestEnv } from './setup-env.js';

export default async function setup(): Promise<void> {
  const env = envSchema.parse(readTestEnv());
  if (env.NODE_ENV !== 'test') {
    throw new Error('apps/api/.env.test must set NODE_ENV=test.');
  }
  if (!env.QUEUE_ENABLED) {
    throw new Error(
      'apps/api/.env.test must not set QUEUE_ENABLED=false. The e2e tests need the queue.',
    );
  }
  if (!env.REDIS_URL?.endsWith('/1')) {
    throw new Error(
      'REDIS_URL in apps/api/.env.test must end in /1. The e2e tests delete the todos queue.',
    );
  }
  if (dialectOf(env.DATABASE_URL) !== 'postgresql') {
    throw new Error(
      'DATABASE_URL in apps/api/.env.test must be a postgres:// or postgresql:// URL. The e2e tests run on PostgreSQL only.',
    );
  }
  const databaseName = new URL(env.DATABASE_URL).pathname.slice(1);
  if (!databaseName.endsWith('_test')) {
    throw new Error(
      `DATABASE_URL in apps/api/.env.test names "${databaseName}". The e2e setup drops its schemas, so the name must end in _test.`,
    );
  }

  const client = new pg.Client({ connectionString: env.DATABASE_URL });
  await client.connect();
  try {
    // The drizzle schema holds the migration journal. Without its drop, migrate() skips
    // every migration and the new public schema stays empty.
    await client.query('DROP SCHEMA IF EXISTS drizzle CASCADE');
    await client.query('DROP SCHEMA IF EXISTS public CASCADE');
    await client.query('CREATE SCHEMA public');
  } finally {
    await client.end();
  }
  await runMigrations(env.DATABASE_URL);
}
