import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import Database from 'better-sqlite3';
import { migrate as migrateSqlite } from 'drizzle-orm/better-sqlite3/migrator';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  describeError,
  migrationsFolder,
  runCli,
  runMigrations,
  sqliteMigrationsFolder,
} from './migrate.js';

// The migrator is a mock, so no test needs a database or waits for a connect timeout.
vi.mock('drizzle-orm/node-postgres/migrator', () => ({ migrate: vi.fn() }));

// The SQLite migrator runs for real by default. A test replaces one call when it must
// read the connection or make a broken migration.
vi.mock('drizzle-orm/better-sqlite3/migrator', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('drizzle-orm/better-sqlite3/migrator')
    >();
  return { migrate: vi.fn(actual.migrate) };
});

type MigrateDb = Parameters<typeof migrateSqlite>[0];

function clientOf(db: MigrateDb): Database.Database {
  return (db as MigrateDb & { $client: Database.Database }).$client;
}

const DATABASE_URL = 'postgresql://starter:s3cret-pw@db.example.com:5432/app';

function fakeLog() {
  return { log: vi.fn(), error: vi.fn() };
}

function allOutput(log: ReturnType<typeof fakeLog>): string {
  return JSON.stringify([...log.log.mock.calls, ...log.error.mock.calls]);
}

let end: ReturnType<typeof vi.spyOn>;
let dir: string;
let sqliteFile: string;
let sqliteUrl: string;

beforeEach(() => {
  end = vi.spyOn(Pool.prototype, 'end');
  dir = mkdtempSync(join(tmpdir(), 'migrate-spec-'));
  sqliteFile = join(dir, 'app.db');
  sqliteUrl = `file:${sqliteFile}`;
});

afterEach(() => {
  vi.mocked(migrate).mockReset();
  vi.mocked(migrateSqlite).mockClear();
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

describe('migrationsFolder', () => {
  it('is the absolute path of apps/api/drizzle', () => {
    expect(isAbsolute(migrationsFolder())).toBe(true);
    expect(migrationsFolder()).toBe(resolve(import.meta.dirname, '../drizzle'));
    expect(existsSync(join(migrationsFolder(), 'meta', '_journal.json'))).toBe(
      true,
    );
  });
});

describe('runMigrations', () => {
  it('applies the migrations from migrationsFolder() and closes the pool', async () => {
    vi.mocked(migrate).mockResolvedValue(undefined);
    await runMigrations(DATABASE_URL);
    expect(migrate).toHaveBeenCalledWith(expect.anything(), {
      migrationsFolder: migrationsFolder(),
    });
    expect(end).toHaveBeenCalledTimes(1);
  });

  it('runs the migrations with no statement timeout', async () => {
    vi.mocked(migrate).mockResolvedValue(undefined);
    await runMigrations(DATABASE_URL);
    const db = vi.mocked(migrate).mock.calls[0]?.[0] as unknown as {
      $client: Pool;
    };
    expect(db.$client.options).toMatchObject({ statement_timeout: 0 });
  });

  it('closes the pool when the migration fails', async () => {
    vi.mocked(migrate).mockRejectedValue(
      new Error('relation "todos" already exists'),
    );
    await expect(runMigrations(DATABASE_URL)).rejects.toThrow('already exists');
    expect(end).toHaveBeenCalledTimes(1);
  });
});

describe('runCli', () => {
  it('returns 0 when the migrations apply', async () => {
    vi.mocked(migrate).mockResolvedValue(undefined);
    const log = fakeLog();
    await expect(runCli({ DATABASE_URL }, log)).resolves.toBe(0);
    expect(allOutput(log)).not.toContain('s3cret-pw');
  });

  it('returns 1 and names DATABASE_URL when it is not set', async () => {
    const log = fakeLog();
    await expect(runCli({}, log)).resolves.toBe(1);
    expect(log.error).toHaveBeenCalledWith(
      expect.stringContaining('DATABASE_URL'),
    );
    expect(migrate).not.toHaveBeenCalled();
  });

  it('returns 1 and never logs the URL or its password when the migration fails', async () => {
    vi.mocked(migrate).mockRejectedValue(
      new Error(`cannot connect to ${DATABASE_URL}`),
    );
    const log = fakeLog();
    await expect(runCli({ DATABASE_URL }, log)).resolves.toBe(1);
    expect(log.error).toHaveBeenCalledWith(
      expect.stringContaining('cannot connect'),
    );
    expect(allOutput(log)).not.toContain('s3cret-pw');
    expect(allOutput(log)).not.toContain(DATABASE_URL);
  });
});

describe('sqliteMigrationsFolder', () => {
  it('is the absolute path of apps/api/drizzle-sqlite', () => {
    expect(isAbsolute(sqliteMigrationsFolder())).toBe(true);
    expect(sqliteMigrationsFolder()).toBe(
      resolve(import.meta.dirname, '../drizzle-sqlite'),
    );
    expect(
      existsSync(join(sqliteMigrationsFolder(), 'meta', '_journal.json')),
    ).toBe(true);
  });
});

describe('runMigrations on SQLite', () => {
  it('creates the file, applies drizzle-sqlite/ with foreign keys off, and closes the file', async () => {
    const real = await vi.importActual<
      typeof import('drizzle-orm/better-sqlite3/migrator')
    >('drizzle-orm/better-sqlite3/migrator');
    let foreignKeys: unknown;
    vi.mocked(migrateSqlite).mockImplementationOnce((db, config) => {
      foreignKeys = clientOf(db).pragma('foreign_keys', { simple: true });
      real.migrate(db, config);
    });
    const close = vi.spyOn(Database.prototype, 'close');

    await runMigrations(sqliteUrl);

    expect(foreignKeys).toBe(0);
    expect(migrateSqlite).toHaveBeenCalledWith(expect.anything(), {
      migrationsFolder: sqliteMigrationsFolder(),
    });
    expect(migrate).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledTimes(1);
    const check = new Database(sqliteFile, { fileMustExist: true });
    try {
      expect(
        check
          .prepare(
            "select name from sqlite_master where type = 'table' and name = 'todos'",
          )
          .get(),
      ).toEqual({ name: 'todos' });
    } finally {
      check.close();
    }
  });
});

describe('runCli on SQLite', () => {
  it('returns 0 and names drizzle-sqlite/', async () => {
    const log = fakeLog();
    await expect(runCli({ DATABASE_URL: sqliteUrl }, log)).resolves.toBe(0);
    expect(log.log).toHaveBeenCalledWith(
      `migrate: the migrations in ${sqliteMigrationsFolder()} are applied.`,
    );
  });

  it('returns 1 and names the table when the migration leaves a broken foreign key', async () => {
    vi.mocked(migrateSqlite).mockImplementationOnce((db) => {
      // The insert succeeds only when foreign_keys is OFF.
      clientOf(db).exec(
        'create table parent (id integer primary key); ' +
          'create table child (id integer primary key, parent_id integer references parent(id)); ' +
          'insert into child values (1, 42);',
      );
    });
    const close = vi.spyOn(Database.prototype, 'close');
    const log = fakeLog();

    await expect(runCli({ DATABASE_URL: sqliteUrl }, log)).resolves.toBe(1);

    expect(log.error).toHaveBeenCalledWith(
      expect.stringContaining(
        'The SQLite migration left broken foreign keys in: child. The migration is recorded, so add a new migration that fixes these rows.',
      ),
    );
    expect(close).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['?', 'x.db?mode=ro'],
    ['#', 'x.db#a'],
  ])('returns 1 for a path with %s and creates no file', async (_, name) => {
    const log = fakeLog();
    await expect(
      runCli({ DATABASE_URL: `file:${join(dir, name)}` }, log),
    ).resolves.toBe(1);
    expect(log.error).toHaveBeenCalledWith(
      expect.stringContaining(
        'The file: path cannot hold ? or #. SQLite reads them as part of the file name.',
      ),
    );
    expect(readdirSync(dir)).toEqual([]);
    expect(migrateSqlite).not.toHaveBeenCalled();
  });

  it('logs the full empty-path message for file:', async () => {
    const log = fakeLog();
    await expect(runCli({ DATABASE_URL: 'file:' }, log)).resolves.toBe(1);
    expect(log.error).toHaveBeenCalledWith(
      'migrate: The file: path is empty. Give a file path, for example file:./data/dev.db.',
    );
  });

  it('returns 1 for an unknown scheme and never logs its password', async () => {
    const log = fakeLog();
    await expect(
      runCli({ DATABASE_URL: 'mysql://u:secretpw@h/db' }, log),
    ).resolves.toBe(1);
    expect(log.error).toHaveBeenCalledWith(
      expect.stringContaining('unknown scheme'),
    );
    expect(allOutput(log)).not.toContain('secretpw');
    expect(migrate).not.toHaveBeenCalled();
    expect(migrateSqlite).not.toHaveBeenCalled();
  });
});

describe('describeError', () => {
  it('keeps the message for a file: value and removes only the full value', () => {
    expect(
      describeError(new Error('disk I/O error'), 'file:./data/dev.db'),
    ).toBe('Error: disk I/O error');
    expect(
      describeError(
        new Error('cannot open file:./data/dev.db'),
        'file:./data/dev.db',
      ),
    ).toBe('Error: cannot open [redacted]');
  });

  it('still removes the password of a postgresql:// value', () => {
    const text = describeError(
      new Error('password authentication failed: s3cret-pw'),
      DATABASE_URL,
    );
    expect(text).not.toContain('s3cret-pw');
    expect(text).toContain('[redacted]');
  });
});
