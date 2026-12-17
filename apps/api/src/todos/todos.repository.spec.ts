import { describe, expect, it } from 'vitest';
import type { PgDatabase } from '../db/db.module.js';
import { PgTodosRepository } from './pg-todos.repository.js';
import { TodosRepository, toTodo } from './todos.repository.js';

const ROW = {
  id: '3f1c9a1e-2b7d-4c8e-9f00-1a2b3c4d5e6f',
  title: 'Buy milk',
  done: true,
  createdAt: new Date('2026-12-13T10:00:00.000Z'),
  updatedAt: new Date('2026-12-13T11:30:00.000Z'),
};

describe('toTodo', () => {
  it('maps a row to a Todo with ISO 8601 dates', () => {
    expect(toTodo(ROW)).toEqual({
      id: '3f1c9a1e-2b7d-4c8e-9f00-1a2b3c4d5e6f',
      title: 'Buy milk',
      done: true,
      createdAt: '2026-12-13T10:00:00.000Z',
      updatedAt: '2026-12-13T11:30:00.000Z',
    });
  });

  it('keeps done as a boolean', () => {
    expect(toTodo({ ...ROW, done: false }).done).toBe(false);
  });
});

describe('PgTodosRepository', () => {
  it('extends the TodosRepository token', () => {
    // The constructor only stores the database, so a stub is enough.
    const repository = new PgTodosRepository({} as PgDatabase);

    expect(repository).toBeInstanceOf(TodosRepository);
  });
});
