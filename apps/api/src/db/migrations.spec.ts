import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// drizzle-kit writes this file. A schema change needs `pnpm db:generate`, not a hand edit.
const sql = readFileSync(
  new URL('../../drizzle/0000_init.sql', import.meta.url),
  'utf8',
);

describe('the first migration', () => {
  it('creates the todos table with explicit SQL column names', () => {
    expect(sql).toContain('CREATE TABLE "todos"');
    for (const fragment of [
      '"created_at"',
      '"updated_at"',
      '"done"',
      'varchar(255)',
    ]) {
      expect(sql).toContain(fragment);
    }
    expect(sql).not.toContain('"createdAt"');
    expect(sql).not.toContain('"updatedAt"');
  });

  it('stores the timestamps with a time zone', () => {
    expect(sql).toMatch(
      /"created_at" timestamp with time zone DEFAULT now\(\) NOT NULL/,
    );
    expect(sql).toMatch(
      /"updated_at" timestamp with time zone DEFAULT now\(\) NOT NULL/,
    );
  });

  it('indexes created_at in descending order', () => {
    expect(sql).toMatch(
      /CREATE INDEX "todos_created_at_idx" ON "todos" .*\("created_at" DESC/,
    );
  });
});
