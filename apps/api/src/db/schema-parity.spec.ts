import { getTableConfig as getPgTableConfig } from 'drizzle-orm/pg-core';
import { getTableConfig as getSqliteTableConfig } from 'drizzle-orm/sqlite-core';
import { describe, expect, expectTypeOf, it } from 'vitest';
import * as pg from './schema.js';
import * as sqlite from './schema.sqlite.js';

type ColumnFacts = {
  name: string;
  notNull: boolean;
  primary: boolean;
  hasDefault: boolean;
  dataType: string;
};

// Keys the facts by the SQL column name, so a renamed column also fails.
function columnFacts(columns: readonly ColumnFacts[]) {
  return Object.fromEntries(
    columns.map((column) => [
      column.name,
      {
        notNull: column.notNull,
        primary: column.primary,
        hasDefault: column.hasDefault,
        dataType: column.dataType,
      },
    ]),
  );
}

const tableNames = Object.keys(pg.dbSchema) as (keyof typeof pg.dbSchema)[];

describe('the SQLite schema', () => {
  it('holds the same tables as the PostgreSQL schema', () => {
    expect(Object.keys(sqlite.sqliteDbSchema).sort()).toEqual(
      Object.keys(pg.dbSchema).sort(),
    );
  });

  it.each(tableNames)(
    'gives the table %s the same columns and indexes',
    (name) => {
      const pgTable = getPgTableConfig(pg.dbSchema[name]);
      const sqliteTable = getSqliteTableConfig(sqlite.sqliteDbSchema[name]);

      expect(sqliteTable.name).toBe(pgTable.name);
      expect(columnFacts(sqliteTable.columns)).toEqual(
        columnFacts(pgTable.columns),
      );
      const byName = (a = '', b = '') => a.localeCompare(b);
      expect(
        sqliteTable.indexes.map((index) => index.config.name).sort(byName),
      ).toEqual(pgTable.indexes.map((index) => index.config.name).sort(byName));
    },
  );

  it('gives the todos rows the same types', () => {
    expectTypeOf<typeof sqlite.todos.$inferSelect>().toEqualTypeOf<
      typeof pg.todos.$inferSelect
    >();
    expectTypeOf<typeof sqlite.todos.$inferInsert>().toEqualTypeOf<
      typeof pg.todos.$inferInsert
    >();
  });
});
