import {
  boolean,
  index,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

// Each column names its SQL column, and there is no `casing` option,
// so `drizzle()` and `drizzle.config.ts` have no setting to keep in step.
export const todos = pgTable(
  'todos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    title: varchar('title', { length: 255 }).notNull(),
    done: boolean('done').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index('todos_created_at_idx').on(t.createdAt.desc())],
);

export type TodoRow = typeof todos.$inferSelect;

export const dbSchema = { todos };
