import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { desc, eq, sql } from 'drizzle-orm';
import type { Database } from '../db/db.module.js';
import { todos, type TodoRow } from '../db/schema.js';
import type { CreateTodo, Todo, UpdateTodo } from './todos.schemas.js';

@Injectable()
export class TodosRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  async list(limit: number): Promise<Todo[]> {
    const rows = await this.db
      .select()
      .from(todos)
      .orderBy(desc(todos.createdAt))
      .limit(limit);
    return rows.map(toTodo);
  }

  async insert(input: CreateTodo): Promise<Todo> {
    const [row] = await this.db
      .insert(todos)
      .values({ title: input.title })
      .returning();
    return toTodo(row);
  }

  async update(id: string, changes: UpdateTodo): Promise<Todo | null> {
    const [row] = await this.db
      .update(todos)
      .set({ ...changes, updatedAt: sql`now()` })
      .where(eq(todos.id, id))
      .returning();
    return row ? toTodo(row) : null;
  }

  async remove(id: string): Promise<boolean> {
    const rows = await this.db
      .delete(todos)
      .where(eq(todos.id, id))
      .returning({ id: todos.id });
    return rows.length > 0;
  }
}

function toTodo(row: TodoRow): Todo {
  return {
    id: row.id,
    title: row.title,
    done: row.done,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
