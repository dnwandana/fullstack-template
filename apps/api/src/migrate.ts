import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { isEntryModule } from './common/entry.js';
import { buildPoolConfig } from './db/db.module.js';

/** Returns the absolute path of the folder with the SQL migrations. */
export function migrationsFolder(): string {
  return fileURLToPath(new URL('../drizzle', import.meta.url));
}

/** Applies the SQL migrations and always closes the pool. */
export async function runMigrations(databaseUrl: string): Promise<void> {
  // statement_timeout 0: an index build or a backfill can run longer than the 10 s request limit.
  const pool = new Pool({
    ...buildPoolConfig(databaseUrl),
    statement_timeout: 0,
  });
  try {
    await migrate(drizzle({ client: pool }), {
      migrationsFolder: migrationsFolder(),
    });
  } finally {
    await pool.end();
  }
}

function errorCode(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | undefined)?.code;
  return typeof code === 'string' ? code : undefined;
}

function describeError(error: unknown, databaseUrl: string): string {
  const err = error instanceof Error ? error : new Error(String(error));
  const code = errorCode(err) ?? errorCode(err.cause);
  let text = `${err.name}${code ? ` ${code}` : ''}: ${err.message}`;
  const secrets = [databaseUrl];
  try {
    const password = decodeURIComponent(new URL(databaseUrl).password);
    if (password) secrets.push(password);
  } catch {
    // A URL that does not parse has no password part to remove.
  }
  for (const secret of secrets) text = text.replaceAll(secret, '[redacted]');
  return text;
}

/** Runs the migrations and returns the exit code. It never logs the database URL. */
export async function runCli(
  env: NodeJS.ProcessEnv,
  log: Pick<Console, 'log' | 'error'>,
): Promise<number> {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) {
    log.error(
      'migrate: DATABASE_URL is not set. Set it in apps/api/.env or in the environment.',
    );
    return 1;
  }
  try {
    await runMigrations(databaseUrl);
    log.log(`migrate: the migrations in ${migrationsFolder()} are applied.`);
    return 0;
  } catch (error) {
    log.error(
      `migrate: the migration failed. ${describeError(error, databaseUrl)}`,
    );
    return 1;
  }
}

if (isEntryModule(import.meta.url)) {
  process.exitCode = await runCli(process.env, console);
}
