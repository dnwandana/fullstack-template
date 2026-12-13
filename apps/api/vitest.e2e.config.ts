import { defineConfig } from 'vitest/config';
import unit from './vitest.config.js';

const unitSetupFiles = unit.test?.setupFiles ?? [];

export default defineConfig({
  ...unit,
  test: {
    ...unit.test,
    include: ['test/**/*.e2e-spec.ts'],
    // setup-env.ts goes first: it must fill process.env before any other file loads.
    setupFiles: [
      './test/setup-env.ts',
      ...(Array.isArray(unitSetupFiles) ? unitSetupFiles : [unitSetupFiles]),
    ],
    globalSetup: ['./test/global-setup.ts'],
    // The files share one database and one Redis database, so they run one after another.
    fileParallelism: false,
    testTimeout: 15_000,
    hookTimeout: 30_000,
  },
});
