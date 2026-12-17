import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { API_ROOT, dialectOf, sqlitePath, sqlitePathError } from './dialect.js';

const UNKNOWN_SCHEME =
  'DATABASE_URL has an unknown scheme. Use postgres://, postgresql://, or file:<path>.';
const EMPTY =
  'The file: path is empty. Give a file path, for example file:./data/dev.db.';
const MEMORY =
  'The file: path cannot be :memory:. Each process gets its own empty database.';
const QUERY =
  'The file: path cannot hold ? or #. SQLite reads them as part of the file name.';
const FOLDER =
  'The file: path cannot end in /. Give the path of a file, not a folder.';
const HOST =
  'The file: path cannot start with // and a host. Use file:./path or file:/absolute/path.';

function messageOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error('expected a throw');
}

describe('API_ROOT', () => {
  it('is the absolute path of the apps/api folder', () => {
    expect(isAbsolute(API_ROOT)).toBe(true);
    const manifest = JSON.parse(
      readFileSync(join(API_ROOT, 'package.json'), 'utf8'),
    ) as { name: string };
    expect(manifest.name).toBe('@fullstack/api');
  });
});

describe('dialectOf', () => {
  it.each([
    ['postgres://app:pw@localhost:5432/app', 'postgresql'],
    ['postgresql://app:pw@localhost:5432/app', 'postgresql'],
    ['file:./data/dev.db', 'sqlite'],
    ['file:/app/data/app.db', 'sqlite'],
  ] as const)('reads %s as %s', (url, dialect) => {
    expect(dialectOf(url)).toBe(dialect);
  });

  it('refuses an unknown scheme with a fixed message', () => {
    const message = messageOf(() => dialectOf('mysql://u:secretpw@h/db'));
    expect(message).toBe(UNKNOWN_SCHEME);
    expect(message).not.toContain('secretpw');
  });
});

describe('sqlitePath', () => {
  const startFolder = process.cwd();

  afterEach(() => {
    process.chdir(startFolder);
  });

  it('resolves a relative path against API_ROOT', () => {
    expect(sqlitePath('file:./data/dev.db')).toBe(
      join(API_ROOT, 'data/dev.db'),
    );
  });

  it('keeps an absolute path', () => {
    expect(sqlitePath('file:/app/data/app.db')).toBe('/app/data/app.db');
  });

  it('gives the same file from another working folder', () => {
    const fromApiRoot = sqlitePath('file:./data/dev.db');
    process.chdir(tmpdir());
    expect(sqlitePath('file:./data/dev.db')).toBe(fromApiRoot);
  });

  it('resolves a relative path against the root argument', () => {
    expect(sqlitePath('file:data/t.db', '/srv/api')).toBe('/srv/api/data/t.db');
  });
});

describe('sqlitePathError', () => {
  it.each([
    ['file:', EMPTY],
    ['file:   ', EMPTY],
    ['file::memory:', MEMORY],
    ['file:./x.db?mode=ro', QUERY],
    ['file:./x.db#part', QUERY],
    ['file:./data/', FOLDER],
    ['file://./data/dev.db', HOST],
    ['file://host/x.db', HOST],
  ])('refuses %j', (url, message) => {
    expect(sqlitePathError(url)).toBe(message);
  });

  it.each([
    'file:./data/dev.db',
    'file:/app/data/app.db',
    'file:///app/data/app.db',
  ])('accepts %s', (url) => {
    expect(sqlitePathError(url)).toBeUndefined();
  });
});
