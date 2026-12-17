import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import Database from 'better-sqlite3';

const PRAGMAS = [
  'journal_mode = WAL',
  'synchronous = NORMAL',
  'foreign_keys = ON',
  'secure_delete = ON',
] as const;

/**
 * Opens the SQLite file at an absolute path and sets the fixed PRAGMAs.
 * Only the migration CLI and the tests pass `create: true`.
 */
export function openSqlite(
  path: string,
  options: { create: boolean },
): Database.Database {
  if (!options.create && !existsSync(path)) {
    throw new Error(
      `SQLite database not found at ${path}. Run the migrations first: pnpm --filter @fullstack/api db:migrate.`,
    );
  }
  let db: Database.Database | undefined;
  try {
    if (options.create) {
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    }
    // fileMustExist also covers a file that disappears after the check above.
    db = new Database(path, { timeout: 5000, fileMustExist: !options.create });
    for (const pragma of PRAGMAS) {
      db.pragma(pragma);
    }
    return db;
  } catch (error) {
    db?.close();
    const code = (error as { code?: unknown }).code;
    throw new Error(
      `Cannot open the SQLite database at ${path} (${typeof code === 'string' ? code : 'unknown'}). Check that the folder exists and that the process user can write to it.`,
      { cause: error },
    );
  }
}
