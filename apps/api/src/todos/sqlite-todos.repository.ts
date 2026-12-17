import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { desc, eq, sql } from 'drizzle-orm';
import type { SqliteDatabase } from '../db/db.module.js';
import { todos } from '../db/schema.sqlite.js';
import type { CreateTodo, Todo, UpdateTodo } from './todos.schemas.js';
import { TodosRepository, toTodo } from './todos.repository.js';

@Injectable()
export class SqliteTodosRepository extends TodosRepository {
  constructor(@InjectDrizzle() private readonly db: SqliteDatabase) {
    super();
  }

  async list(limit: number): Promise<Todo[]> {
    // Millisecond timestamps can tie. rowid keeps the newest-first order stable.
    const rows = await this.db
      .select()
      .from(todos)
      .orderBy(desc(todos.createdAt), desc(sql`rowid`))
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
    // SQLite has no now(). SQLite text compares with case, and randomUUID() writes lowercase.
    const [row] = await this.db
      .update(todos)
      .set({ ...changes, updatedAt: new Date() })
      .where(eq(todos.id, id.toLowerCase()))
      .returning();
    return row ? toTodo(row) : null;
  }

  async remove(id: string): Promise<boolean> {
    const rows = await this.db
      .delete(todos)
      .where(eq(todos.id, id.toLowerCase()))
      .returning({ id: todos.id });
    return rows.length > 0;
  }
}
