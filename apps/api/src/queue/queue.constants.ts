import type { JobsOptions } from 'bullmq';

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

/** `attempts: 3` means 3 runs in total, not 3 retries. */
export const DEFAULT_JOB_OPTIONS: JobsOptions = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 1000 },
  removeOnComplete: 100,
  removeOnFail: 500,
};
