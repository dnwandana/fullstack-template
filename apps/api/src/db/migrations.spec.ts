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

type Journal = { dialect: string; entries: { tag: string }[] };

const SQLITE_FOLDER = new URL('../../drizzle-sqlite/', import.meta.url);

// Reads the journal for the file name, because drizzle-kit selects the name.
function readFirstSqliteMigration(): { journal: Journal; sql: string } {
  const journal = JSON.parse(
    readFileSync(new URL('meta/_journal.json', SQLITE_FOLDER), 'utf8'),
  ) as Journal;
  const sql = readFileSync(
    new URL(`${journal.entries[0].tag}.sql`, SQLITE_FOLDER),
    'utf8',
  );
  return { journal, sql };
}

describe('the first SQLite migration', () => {
  it('is a SQLite migration', () => {
    expect(readFirstSqliteMigration().journal.dialect).toBe('sqlite');
  });

  it('creates the todos table with explicit SQL column names', () => {
    const { sql } = readFirstSqliteMigration();
    expect(sql).toContain('CREATE TABLE `todos`');
    for (const fragment of [
      '`id` text PRIMARY KEY NOT NULL',
      '`title` text(255) NOT NULL',
      '`done` integer DEFAULT false NOT NULL',
      '`created_at` integer NOT NULL',
      '`updated_at` integer NOT NULL',
    ]) {
      expect(sql).toContain(fragment);
    }
    expect(sql).not.toContain('`createdAt`');
    expect(sql).not.toContain('`updatedAt`');
  });

  it('indexes created_at in ascending order', () => {
    const { sql } = readFirstSqliteMigration();
    expect(sql).toContain(
      'CREATE INDEX `todos_created_at_idx` ON `todos` (`created_at`);',
    );
    expect(sql).not.toContain('DESC');
  });
});
