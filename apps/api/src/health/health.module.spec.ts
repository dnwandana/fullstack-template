import { describe, expect, it } from 'vitest';
import { TodosQueueModule } from '../todos/todos.queue.js';
import { HealthModule } from './health.module.js';

describe('HealthModule', () => {
  it('imports TodosQueueModule for the Redis ping', () => {
    expect(Reflect.getMetadata('imports', HealthModule)).toContain(
      TodosQueueModule,
    );
  });
});
