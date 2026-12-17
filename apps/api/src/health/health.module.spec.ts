import { ConfigModule } from '@nestjs/config';
import { beforeAll, describe, expect, it } from 'vitest';
import { TodosQueueWhenEnabled } from '../todos/todos.queue-when-enabled.js';
import { HealthModule } from './health.module.js';

describe('HealthModule', () => {
  beforeAll(async () => {
    // The import starts the 5 s timer of registerWhen. This signal stops it.
    await ConfigModule.forRoot({ ignoreEnvFile: true });
  });

  it('imports TodosQueueWhenEnabled for the Redis ping', () => {
    expect(Reflect.getMetadata('imports', HealthModule)).toContain(
      TodosQueueWhenEnabled,
    );
  });
});
