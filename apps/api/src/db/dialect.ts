import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type Dialect = 'postgresql' | 'sqlite';

const FILE_PREFIX = 'file:';

/** The absolute path of `apps/api`. The same value holds for `src/db/` and `dist/db/`. */
export const API_ROOT: string = fileURLToPath(
  new URL('../..', import.meta.url),
);

/** Returns the dialect that the scheme of the URL selects. */
export function dialectOf(url: string): Dialect {
  if (url.startsWith('postgres://') || url.startsWith('postgresql://')) {
    return 'postgresql';
  }
  if (url.startsWith(FILE_PREFIX)) {
    return 'sqlite';
  }
  throw new Error(
    'DATABASE_URL has an unknown scheme. Use postgres://, postgresql://, or file:<path>.',
  );
}

/** Returns a fixed message for an invalid `file:` path, or `undefined` when the path is valid. */
export function sqlitePathError(url: string): string | undefined {
  const path = url.slice(FILE_PREFIX.length);
  if (path.trim() === '') {
    return 'The file: path is empty. Give a file path, for example file:./data/dev.db.';
  }
  if (path === ':memory:') {
    return 'The file: path cannot be :memory:. Each process gets its own empty database.';
  }
  if (path.includes('?') || path.includes('#')) {
    return 'The file: path cannot hold ? or #. SQLite reads them as part of the file name.';
  }
  if (path.endsWith('/')) {
    return 'The file: path cannot end in /. Give the path of a file, not a folder.';
  }
  // file://./x.db would resolve to /x.db. file:///x.db has an empty host and stays valid.
  if (path.startsWith('//') && !path.startsWith('///')) {
    return 'The file: path cannot start with // and a host. Use file:./path or file:/absolute/path.';
  }
  return undefined;
}

/** Returns the absolute path of a `file:` value. A relative path resolves against `root`. */
export function sqlitePath(url: string, root: string = API_ROOT): string {
  return resolve(root, url.slice(FILE_PREFIX.length));
}
