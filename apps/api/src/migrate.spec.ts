import { existsSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { migrationsFolder, runCli, runMigrations } from './migrate.js';

// The migrator is a mock, so no test needs a database or waits for a connect timeout.
vi.mock('drizzle-orm/node-postgres/migrator', () => ({ migrate: vi.fn() }));

const DATABASE_URL = 'postgresql://starter:s3cret-pw@db.example.com:5432/app';

function fakeLog() {
  return { log: vi.fn(), error: vi.fn() };
}

function allOutput(log: ReturnType<typeof fakeLog>): string {
  return JSON.stringify([...log.log.mock.calls, ...log.error.mock.calls]);
}

let end: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  end = vi.spyOn(Pool.prototype, 'end');
});

afterEach(() => {
  vi.mocked(migrate).mockReset();
  vi.restoreAllMocks();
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
