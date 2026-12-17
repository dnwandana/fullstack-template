import type { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { Test } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { configModule } from '../src/config/env.js';
import {
  DbModule,
  isSqliteDatabase,
  type AppDatabase,
} from '../src/db/db.module.js';
import { todos } from '../src/db/schema.js';
import { todos as sqliteTodos } from '../src/db/schema.sqlite.js';
import { QueueModule } from '../src/queue/queue.module.js';
import { TodosQueueModule } from '../src/todos/todos.queue.js';
import { TodosRepository } from '../src/todos/todos.repository.js';
import { todosRepositoryProvider } from '../src/todos/todos.repository.provider.js';
import { resetState } from './utils.js';

const MISSING_ID = '00000000-0000-4000-8000-000000000000';
const ISO_8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const LONG_AGO = '2020-01-01T00:00:00.000Z';

describe('TodosRepository (e2e)', () => {
  let app: INestApplication;
  let repository: TodosRepository;

  beforeAll(async () => {
    // TodosModule joins AppModule only in task 17, so this module wires the repository itself.
    // TodosQueueModule is here because resetState() obliterates the todos queue.
    // QueueModule gives that queue its Redis connection.
    const moduleRef = await Test.createTestingModule({
      imports: [
        configModule(),
        DbModule,
        QueueModule.forProducer(),
        TodosQueueModule,
      ],
      providers: [todosRepositoryProvider],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    repository = app.get(TodosRepository);
  });

  beforeEach(async () => {
    await resetState(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('inserts a to-do and returns ISO 8601 dates', async () => {
    const todo = await repository.insert({ title: 'Buy milk' });

    expect(todo).toEqual({
      id: expect.any(String),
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

  it('updates the given fields and sets updatedAt', async () => {
    const todo = await repository.insert({ title: 'Buy milk' });
    // Move updated_at into the past, so the new value is surely later.
    const db = app.get<AppDatabase>(getDrizzleToken());
    if (isSqliteDatabase(db)) {
      await db
        .update(sqliteTodos)
        .set({ updatedAt: new Date(LONG_AGO) })
        .where(eq(sqliteTodos.id, todo.id));
    } else {
      await db
        .update(todos)
        .set({ updatedAt: new Date(LONG_AGO) })
        .where(eq(todos.id, todo.id));
    }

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

  it('changes the title and keeps done', async () => {
    const todo = await repository.insert({ title: 'Buy milk' });

    const updated = await repository.update(todo.id, { title: 'Buy bread' });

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

  it('returns false when remove finds no row', async () => {
    await expect(repository.remove(MISSING_ID)).resolves.toBe(false);
  });
});
