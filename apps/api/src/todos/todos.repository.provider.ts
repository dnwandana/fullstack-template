import type { FactoryProvider } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { isSqliteDatabase, type AppDatabase } from '../db/db.module.js';
import { PgTodosRepository } from './pg-todos.repository.js';
import { SqliteTodosRepository } from './sqlite-todos.repository.js';
import { TodosRepository } from './todos.repository.js';

// In its own file: a provider in todos.repository.ts gives an import cycle.
export const todosRepositoryProvider: FactoryProvider<TodosRepository> = {
  provide: TodosRepository,
  inject: [getDrizzleToken()],
  useFactory: (db: AppDatabase): TodosRepository =>
    isSqliteDatabase(db)
      ? new SqliteTodosRepository(db)
      : new PgTodosRepository(db),
};
