import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from 'vitest';
import type { TodoCreatedPayload } from '../queue/queue.constants.js';
import { TodoProcessor } from './todo.processor.js';

const TODO_ID = '3f1c9a1e-2b7d-4c8e-9f00-1a2b3c4d5e6f';
const JOB_ID = `todo.created-${TODO_ID}`;
const TITLE = 'Secret title';

/** The extra title in data proves that the processor logs ids only. */
function fakeJob(
  overrides: Partial<Job<TodoCreatedPayload>> = {},
): Job<TodoCreatedPayload> {
  return {
    id: JOB_ID,
    name: 'todo.created',
    data: { todoId: TODO_ID, title: TITLE },
    attemptsMade: 0,
    opts: { attempts: 3 },
    ...overrides,
  } as unknown as Job<TodoCreatedPayload>;
}

describe('TodoProcessor', () => {
  let processor: TodoProcessor;
  let log: MockInstance;
  let logError: MockInstance;

  beforeEach(() => {
    log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    logError = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    processor = new TodoProcessor();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('process', () => {
    it('logs "todo created" with todoId and jobId', async () => {
      await expect(processor.process(fakeJob())).resolves.toBeUndefined();

      expect(log).toHaveBeenCalledTimes(1);
      expect(log).toHaveBeenCalledWith({
        msg: 'todo created',
        todoId: TODO_ID,
        jobId: JOB_ID,
      });
      expect(JSON.stringify(log.mock.calls)).not.toContain(TITLE);
    });

    it('writes one more line and nothing else on a second run', async () => {
      await processor.process(fakeJob());
      await processor.process(fakeJob());

      expect(log).toHaveBeenCalledTimes(2);
    });

    it('throws for an unknown job name', async () => {
      await expect(
        processor.process(fakeJob({ name: 'todo.unknown' })),
      ).rejects.toThrow('todo.unknown');
      expect(log).not.toHaveBeenCalled();
    });
  });

  describe('onFailed', () => {
    it('does not log while attempts remain', () => {
      processor.onFailed(fakeJob({ attemptsMade: 2 }), new Error('boom'));

      expect(logError).not.toHaveBeenCalled();
    });

    it('logs ids, attemptsMade, and the error on the last attempt', () => {
      processor.onFailed(fakeJob({ attemptsMade: 3 }), new TypeError('boom'));

      expect(logError).toHaveBeenCalledTimes(1);
      expect(logError).toHaveBeenCalledWith({
        msg: 'job failed',
        jobId: JOB_ID,
        attemptsMade: 3,
        errorName: 'TypeError',
        errorMessage: 'boom',
      });
      expect(JSON.stringify(logError.mock.calls)).not.toContain(TITLE);
    });

    it('treats a job without an attempts option as one attempt', () => {
      processor.onFailed(
        fakeJob({ attemptsMade: 1, opts: {} }),
        new Error('boom'),
      );

      expect(logError).toHaveBeenCalledTimes(1);
    });
  });
});
