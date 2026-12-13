import { BullModule, getQueueToken } from '@nestjs/bullmq';
import { describe, expect, it } from 'vitest';
import {
  jobIdFor,
  TODO_CREATED_JOB,
  TODOS_QUEUE,
  TodosQueueModule,
} from './todos.queue.js';

const TODO_ID = '0193f1c2-7d4e-7c3a-9f1b-2a6c5e8d4b10';

describe('todos queue', () => {
  it('names the queue and the job', () => {
    expect(TODOS_QUEUE).toBe('todos');
    expect(TODO_CREATED_JOB).toBe('todo.created');
  });

  it('builds a job id that BullMQ accepts', () => {
    const id = jobIdFor(TODO_ID);
    expect(id).toBe(`todo.created-${TODO_ID}`);
    expect(id).not.toContain(':');
    expect(Number.isInteger(Number(id))).toBe(false);
  });

  it('registers the todos queue in one module object', () => {
    expect(TodosQueueModule.module).toBe(BullModule);
    expect(TodosQueueModule.exports).toEqual([
      expect.objectContaining({ provide: getQueueToken(TODOS_QUEUE) }),
    ]);
  });
});
