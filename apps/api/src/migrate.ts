import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle as drizzleSqlite } from 'drizzle-orm/better-sqlite3';
import { migrate as migrateSqlite } from 'drizzle-orm/better-sqlite3/migrator';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { isEntryModule } from './common/entry.js';
import {
  API_ROOT,
  dialectOf,
  sqlitePath,
  sqlitePathError,
} from './db/dialect.js';
import { buildPoolConfig } from './db/db.module.js';
import { openSqlite } from './db/sqlite.js';

/** Returns the absolute path of the folder with the SQL migrations. */
export function migrationsFolder(): string {
  return fileURLToPath(new URL('../drizzle', import.meta.url));
}

/** Returns the absolute path of the folder with the SQLite migrations. */
export function sqliteMigrationsFolder(): string {
  return join(API_ROOT, 'drizzle-sqlite');
}

function runSqliteMigrations(path: string): void {
  const client = openSqlite(path, { create: true });
  try {
    // The migrator runs all migrations in one transaction, and SQLite ignores this
    // PRAGMA inside a transaction. A table rebuild with foreign keys on can cascade.
    client.pragma('foreign_keys = OFF');
    migrateSqlite(drizzleSqlite({ client }), {
      migrationsFolder: sqliteMigrationsFolder(),
    });
    const broken = client.pragma('foreign_key_check') as { table: string }[];
    if (broken.length > 0) {
      const tables = [...new Set(broken.map((row) => row.table))].join(', ');
      throw new Error(
        `The SQLite migration left broken foreign keys in: ${tables}. The migration is recorded, so add a new migration that fixes these rows.`,
      );
    }
  } finally {
    client.close();
  }
}

/** Applies the SQL migrations of the dialect of the URL, and always closes the connection. */
export async function runMigrations(databaseUrl: string): Promise<void> {
  if (dialectOf(databaseUrl) === 'sqlite') {
    // The CLI reads DATABASE_URL without env.ts, so it must refuse a bad path itself.
    // Otherwise it creates a file such as ":memory:" or "x.db?mode=ro".
    const pathError = sqlitePathError(databaseUrl);
    if (pathError) throw new Error(pathError);
    runSqliteMigrations(sqlitePath(databaseUrl));
    return;
  }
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

/** Returns the error text with the database URL and its password removed. */
export function describeError(error: unknown, databaseUrl: string): string {
  const err = error instanceof Error ? error : new Error(String(error));
  const code = errorCode(err) ?? errorCode(err.cause);
  let text = `${err.name}${code ? ` ${code}` : ''}: ${err.message}`;
  const secrets = [databaseUrl];
  // A file: value has no password, and no code calls new URL() on it.
  if (!databaseUrl.startsWith('file:')) {
    try {
      const password = decodeURIComponent(new URL(databaseUrl).password);
      if (password) secrets.push(password);
    } catch {
      // A URL that does not parse has no password part to remove.
    }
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
  // describeError removes each copy of the URL. For DATABASE_URL=file: that also cuts the
  // fixed message, so the CLI logs a path error before the try.
  const pathError = databaseUrl.startsWith('file:')
    ? sqlitePathError(databaseUrl)
    : undefined;
  if (pathError) {
    log.error(`migrate: ${pathError}`);
    return 1;
  }
  try {
    await runMigrations(databaseUrl);
    const folder =
      dialectOf(databaseUrl) === 'sqlite'
        ? sqliteMigrationsFolder()
        : migrationsFolder();
    log.log(`migrate: the migrations in ${folder} are applied.`);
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
