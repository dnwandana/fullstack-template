import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { desc, eq, sql } from 'drizzle-orm';
import type { PgDatabase } from '../db/db.module.js';
import { todos } from '../db/schema.js';
import type { CreateTodo, Todo, UpdateTodo } from './todos.schemas.js';
import { TodosRepository, toTodo } from './todos.repository.js';

@Injectable()
export class PgTodosRepository extends TodosRepository {
  constructor(@InjectDrizzle() private readonly db: PgDatabase) {
    super();
  }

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
