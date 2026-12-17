import { randomUUID } from 'node:crypto';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

// The SQLite copy of schema.ts. schema-parity.spec.ts keeps the two files in step.
export const todos = sqliteTable(
  'todos',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    // SQLite does not enforce the length. The Zod schema of the body does.
    title: text('title', { length: 255 }).notNull(),
    done: integer('done', { mode: 'boolean' }).notNull().default(false),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  // Ascending: SQLite index columns in Drizzle 0.45 have no .desc(). SQLite reads the index backwards.
  (t) => [index('todos_created_at_idx').on(t.createdAt)],
);

export type SqliteTodoRow = typeof todos.$inferSelect;

export const sqliteDbSchema = { todos };
