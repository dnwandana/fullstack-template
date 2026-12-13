import { BullModule } from '@nestjs/bullmq';
import type { DynamicModule } from '@nestjs/common';
import { DEFAULT_JOB_OPTIONS } from '../queue/queue.module.js';

export const TODOS_QUEUE = 'todos';
export const TODO_CREATED_JOB = 'todo.created';

/** Jobs carry ids, not rows. */
export type TodoCreatedPayload = { todoId: string };

/**
 * Returns the fixed job id for a to-do. BullMQ refuses a custom job id that holds `:` or is an
 * integer. The fixed id makes a second `add()` for the same to-do a no-op.
 */
export function jobIdFor(todoId: string): string {
  return `todo.created-${todoId}`;
}

/**
 * Registers the todos queue. Keep it one const: Nest 12 keys a dynamic module by reference, so
 * every importer shares one module, one `Queue`, and one Redis connection. A factory function or
 * a second `registerQueue` call gives one `Queue` and one Redis connection per importer.
 */
export const TodosQueueModule: DynamicModule = BullModule.registerQueue({
  name: TODOS_QUEUE,
  defaultJobOptions: DEFAULT_JOB_OPTIONS,
});
