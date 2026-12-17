import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const ENV_TEST = new URL('../.env.test', import.meta.url);

/** Returns the values of apps/api/.env.test. Throws when the file is missing. */
export function readTestEnv(): Record<string, string> {
  if (!existsSync(ENV_TEST)) {
    throw new Error(
      'apps/api/.env.test is missing. Copy .env.test.example to .env.test and set the test database.',
    );
  }
  return parseEnv(readFileSync(ENV_TEST, 'utf8')) as Record<string, string>;
}

// Vitest runs this file before each test file imports anything. The values override the shell,
// so a DATABASE_URL of the dev database never reaches a test.
// The e2e tests need the queue, so a QUEUE_ENABLED=false from the shell must not reach them.
delete process.env.QUEUE_ENABLED;
Object.assign(process.env, readTestEnv());
