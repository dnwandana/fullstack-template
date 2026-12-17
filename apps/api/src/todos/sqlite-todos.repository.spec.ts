import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SqliteDatabase } from '../db/db.module.js';
import { dbSchema } from '../db/schema.js';
import { sqliteDbSchema, todos } from '../db/schema.sqlite.js';
import { openSqlite } from '../db/sqlite.js';
import { PgTodosRepository } from './pg-todos.repository.js';
import { SqliteTodosRepository } from './sqlite-todos.repository.js';
import { todosRepositoryProvider } from './todos.repository.provider.js';

const MIGRATIONS_FOLDER = fileURLToPath(
  new URL('../../drizzle-sqlite', import.meta.url),
);
const MISSING_ID = '00000000-0000-4000-8000-000000000000';
const ISO_8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const LONG_AGO = '2020-01-01T00:00:00.000Z';
const SAME_TIME = new Date('2026-12-17T10:00:00.000Z');

/** Opens a new SQLite file in a temp folder and applies the real migrations. */
function openMigratedDatabase(): { db: SqliteDatabase; close: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'sqlite-todos-'));
  const client = openSqlite(join(dir, 't.db'), { create: true });
  const db = drizzle({ client, schema: sqliteDbSchema });
  migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  return {
    db,
    close: () => {
      client.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

describe('SqliteTodosRepository', () => {
  let db: SqliteDatabase;
  let close: () => void;
  let repository: SqliteTodosRepository;

  beforeEach(() => {
    ({ db, close } = openMigratedDatabase());
    repository = new SqliteTodosRepository(db);
  });

  afterEach(() => {
    close();
  });

  it('inserts a to-do and returns ISO 8601 dates', async () => {
    const todo = await repository.insert({ title: 'Buy milk' });

    expect(todo).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      title: 'Buy milk',
      done: false,
      createdAt: expect.stringMatching(ISO_8601),
      updatedAt: expect.stringMatching(ISO_8601),
    });
  });

  it('lists newest first and applies the limit', async () => {
    const first = await repository.insert({ title: 'first' });
    const second = await repository.insert({ title: 'second' });
    const third = await repository.insert({ title: 'third' });

    const all = await repository.list(100);
    expect(all.map((todo) => todo.id)).toEqual([third.id, second.id, first.id]);

    const limited = await repository.list(2);
    expect(limited.map((todo) => todo.id)).toEqual([third.id, second.id]);
  });

  it('lists the later row first when two rows have the same created_at', async () => {
    const earlier = await repository.insert({ title: 'earlier' });
    const later = await repository.insert({ title: 'later' });
    await db.update(todos).set({ createdAt: SAME_TIME });

    const all = await repository.list(100);

    expect(all.map((todo) => todo.id)).toEqual([later.id, earlier.id]);
  });

  it('updates the given fields and sets updatedAt', async () => {
    const todo = await repository.insert({ title: 'Buy milk' });
    // Move updated_at into the past, so the new value is surely later.
    await db
      .update(todos)
      .set({ updatedAt: new Date(LONG_AGO) })
      .where(eq(todos.id, todo.id));

    const updated = await repository.update(todo.id, { done: true });

    expect(updated).toEqual({
      id: todo.id,
      title: 'Buy milk',
      done: true,
      createdAt: todo.createdAt,
      updatedAt: expect.stringMatching(ISO_8601),
    });
    expect(Date.parse(updated!.updatedAt)).toBeGreaterThan(
      Date.parse(LONG_AGO),
    );
  });

  it('finds the row for update when the id is uppercase', async () => {
    const todo = await repository.insert({ title: 'Buy milk' });

    const updated = await repository.update(todo.id.toUpperCase(), {
      title: 'Buy bread',
    });

    expect(updated).toMatchObject({
      id: todo.id,
      title: 'Buy bread',
      done: false,
    });
  });

  it('returns null when update finds no row', async () => {
    await expect(
      repository.update(MISSING_ID, { done: true }),
    ).resolves.toBeNull();
  });

  it('removes a to-do and returns true', async () => {
    const todo = await repository.insert({ title: 'Buy milk' });

    await expect(repository.remove(todo.id)).resolves.toBe(true);
    await expect(repository.list(100)).resolves.toEqual([]);
  });

  it('finds the row for remove when the id is uppercase', async () => {
    const todo = await repository.insert({ title: 'Buy milk' });

    await expect(repository.remove(todo.id.toUpperCase())).resolves.toBe(true);
    await expect(repository.list(100)).resolves.toEqual([]);
  });

  it('returns false when remove finds no row', async () => {
    await expect(repository.remove(MISSING_ID)).resolves.toBe(false);
  });
});

describe('todosRepositoryProvider', () => {
  it('gives a SqliteTodosRepository for a SQLite database', () => {
    const { db, close } = openMigratedDatabase();
    try {
      expect(todosRepositoryProvider.useFactory(db)).toBeInstanceOf(
        SqliteTodosRepository,
      );
    } finally {
      close();
    }
  });

  it('gives a PgTodosRepository for a PostgreSQL database', async () => {
    // pg opens no connection before the first query, so the test needs no server.
    const pool = new Pool({
      connectionString: 'postgresql://pg_user:pg_password@127.0.0.1:1/none',
    });
    const db = drizzlePg({ client: pool, schema: dbSchema });

    expect(todosRepositoryProvider.useFactory(db)).toBeInstanceOf(
      PgTodosRepository,
    );
    await pool.end();
  });
});
