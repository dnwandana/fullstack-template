import { BullModule } from '@nestjs/bullmq';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Each test loads a new copy of the file, because registerWhen reads process.env once.
async function load() {
  vi.resetModules();
  const { ConfigModule } = await import('@nestjs/config');
  // registerWhen waits for this signal. The signal also stops its 5 s timer.
  await ConfigModule.forRoot({ ignoreEnvFile: true });
  const { TodosQueueWhenEnabled } =
    await import('./todos.queue-when-enabled.js');
  return TodosQueueWhenEnabled;
}

describe('TodosQueueWhenEnabled', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('imports and exports TodosQueueModule when QUEUE_ENABLED is not set', async () => {
    vi.stubEnv('QUEUE_ENABLED', undefined);
    const conditional = await load();
    expect(conditional.imports).toEqual([
      expect.objectContaining({ module: BullModule }),
    ]);
    expect(conditional.exports).toEqual(conditional.imports);
  });

  it('imports nothing when QUEUE_ENABLED is false', async () => {
    vi.stubEnv('QUEUE_ENABLED', 'false');
    const conditional = await load();
    expect(conditional.imports).toEqual([]);
    expect(conditional.exports).toEqual([]);
  });
});
