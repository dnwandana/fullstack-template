import type { TodoRow } from '../db/schema.js';
import type { SqliteTodoRow } from '../db/schema.sqlite.js';
import type { CreateTodo, Todo, UpdateTodo } from './todos.schemas.js';

/** Is the injection token and the contract. Each dialect has its own subclass. */
export abstract class TodosRepository {
  abstract list(limit: number): Promise<Todo[]>;
  abstract insert(input: CreateTodo): Promise<Todo>;
  abstract update(id: string, changes: UpdateTodo): Promise<Todo | null>;
  abstract remove(id: string): Promise<boolean>;
}

export function toTodo(row: TodoRow | SqliteTodoRow): Todo {
  return {
    id: row.id,
    title: row.title,
    done: row.done,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
