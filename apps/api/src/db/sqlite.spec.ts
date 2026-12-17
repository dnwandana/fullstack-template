import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openSqlite } from './sqlite.js';

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'sqlite-spec-'));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('openSqlite', () => {
  it('makes a missing parent folder with mode 0700 when create is true', () => {
    const dir = join(root, 'data');
    openSqlite(join(dir, 'app.db'), { create: true }).close();
    expect(statSync(dir).mode & 0o777).toBe(0o700);
    expect(existsSync(join(dir, 'app.db'))).toBe(true);
  });

  it('sets the four PRAGMAs and the busy timeout', () => {
    const db = openSqlite(join(root, 'data', 'app.db'), { create: true });
    try {
      expect(db.pragma('journal_mode', { simple: true })).toBe('wal');
      expect(db.pragma('synchronous', { simple: true })).toBe(1);
      expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
      expect(db.pragma('secure_delete', { simple: true })).toBe(1);
      expect(db.pragma('busy_timeout', { simple: true })).toBe(5000);
    } finally {
      db.close();
    }
  });

  it('opens an existing file when create is false', () => {
    const path = join(root, 'app.db');
    openSqlite(path, { create: true }).close();
    const db = openSqlite(path, { create: false });
    try {
      expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
    } finally {
      db.close();
    }
  });

  it('stops with the path when create is false and the file is missing', () => {
    const path = join(root, 'app.db');
    expect(() => openSqlite(path, { create: false })).toThrow(
      `SQLite database not found at ${path}. Run the migrations first: pnpm --filter @fullstack/api db:migrate.`,
    );
    expect(existsSync(path)).toBe(false);
  });
});
