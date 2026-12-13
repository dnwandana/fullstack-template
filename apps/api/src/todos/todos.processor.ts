import { Logger } from '@nestjs/common';
import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { errorCodes } from '../common/error-codes.js';
import {
  TODO_CREATED_JOB,
  TODOS_QUEUE,
  type TodoCreatedPayload,
} from './todos.queue.js';

@Processor(TODOS_QUEUE)
export class TodoProcessor extends WorkerHost {
  private readonly logger = new Logger(TodoProcessor.name);

  async process(job: Job<TodoCreatedPayload>): Promise<void> {
    switch (job.name) {
      case TODO_CREATED_JOB:
        // A real job loads the row here, then sends an email or calls a webhook. A missing row
        // (deleted after the enqueue) counts as done. Keep the job idempotent: BullMQ can run it
        // again after a crash. Do not put user data in an error message: BullMQ keeps it as
        // `failedReason` in Redis.
        this.logger.log({
          msg: 'todo created',
          todoId: job.data.todoId,
          jobId: job.id,
        });
        return;
      default:
        // The job fails and stays in the failed set.
        throw new Error(`Unknown job name: ${job.name}`);
    }
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<TodoCreatedPayload>, error: Error): void {
    if (job.attemptsMade < (job.opts.attempts ?? 1)) return;
    this.logger.error({
      msg: 'job failed',
      jobId: job.id,
      attemptsMade: job.attemptsMade,
      errorName: error.name,
      ...errorCodes(error),
    });
  }
}
