import { Logger, NotFoundException } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { Test } from '@nestjs/testing';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from 'vitest';
import { TODOS_QUEUE } from './todos.queue.js';
import { TodosRepository } from './todos.repository.js';
import type { Todo } from './todos.schemas.js';
import {
  ENQUEUE_TIMEOUT_MS,
  LIST_LIMIT,
  TodosService,
} from './todos.service.js';

const TITLE = 'Secret title';
const TODO: Todo = {
  id: '3f1c9a1e-2b7d-4c8e-9f00-1a2b3c4d5e6f',
  title: TITLE,
  done: false,
  createdAt: '2026-12-13T10:00:00.000Z',
  updatedAt: '2026-12-13T10:00:00.000Z',
};
const MISSING_ID = '00000000-0000-4000-8000-000000000000';

describe('TodosService', () => {
  const repository = {
    list: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  };
  const queue = { add: vi.fn() };
  let service: TodosService;
  let logError: MockInstance;

  beforeEach(async () => {
    vi.resetAllMocks();
    logError = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const moduleRef = await Test.createTestingModule({
      providers: [
        TodosService,
        { provide: TodosRepository, useValue: repository },
        { provide: getQueueToken(TODOS_QUEUE), useValue: queue },
      ],
    }).compile();
    service = moduleRef.get(TodosService);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function expectErrorLogWithoutTitle(): void {
    expect(logError).toHaveBeenCalledTimes(1);
    expect(logError).toHaveBeenCalledWith(
      expect.objectContaining({ todoId: TODO.id }),
    );
    expect(JSON.stringify(logError.mock.calls)).not.toContain(TITLE);
  }

  it('uses the limits of the spec', () => {
    expect(LIST_LIMIT).toBe(100);
    expect(ENQUEUE_TIMEOUT_MS).toBe(2000);
  });

  it('lists at most LIST_LIMIT to-dos as { items }', async () => {
    repository.list.mockResolvedValue([TODO]);

    await expect(service.list()).resolves.toEqual({ items: [TODO] });
    expect(repository.list).toHaveBeenCalledWith(100);
  });

  it('inserts the to-do and enqueues todo.created with the jobId todo.created-<id>', async () => {
    repository.insert.mockResolvedValue(TODO);
    queue.add.mockResolvedValue({ id: `todo.created-${TODO.id}` });

    await expect(service.create({ title: TITLE })).resolves.toEqual(TODO);

    expect(repository.insert).toHaveBeenCalledWith({ title: TITLE });
    expect(queue.add).toHaveBeenCalledWith(
      'todo.created',
      { todoId: TODO.id },
      { jobId: `todo.created-${TODO.id}` },
    );
    expect(logError).not.toHaveBeenCalled();
  });

  it('returns the to-do after 2000 ms when add() never settles', async () => {
    vi.useFakeTimers();
    repository.insert.mockResolvedValue(TODO);
    queue.add.mockReturnValue(new Promise(() => undefined));

    let settled = false;
    const result = service.create({ title: TITLE }).finally(() => {
      settled = true;
    });

    await vi.advanceTimersByTimeAsync(1999);
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toEqual(TODO);
    expectErrorLogWithoutTitle();
  });

  it('returns the to-do when add() rejects', async () => {
    repository.insert.mockResolvedValue(TODO);
    queue.add.mockRejectedValue(new Error('Connection is closed.'));

    await expect(service.create({ title: TITLE })).resolves.toEqual(TODO);
    expectErrorLogWithoutTitle();
  });

  it('does not enqueue when the insert fails', async () => {
    repository.insert.mockRejectedValue(new Error('insert failed'));

    await expect(service.create({ title: TITLE })).rejects.toThrow(
      'insert failed',
    );
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('returns the to-do at once and adds no job when there is no queue', async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        TodosService,
        { provide: TodosRepository, useValue: repository },
      ],
    }).compile();
    const serviceWithoutQueue = moduleRef.get(TodosService);
    repository.insert.mockResolvedValue(TODO);
    // Fake timers: a 2 s race would never end, so the test proves the early return.
    vi.useFakeTimers();

    await expect(serviceWithoutQueue.create({ title: TITLE })).resolves.toEqual(
      TODO,
    );
    expect(repository.insert).toHaveBeenCalledWith({ title: TITLE });
    expect(queue.add).not.toHaveBeenCalled();
    expect(logError).not.toHaveBeenCalled();
  });

  it('returns the updated to-do', async () => {
    const updated = { ...TODO, done: true };
    repository.update.mockResolvedValue(updated);

    await expect(service.update(TODO.id, { done: true })).resolves.toEqual(
      updated,
    );
    expect(repository.update).toHaveBeenCalledWith(TODO.id, { done: true });
  });

  it('throws NotFoundException "Todo <id> not found" when update finds no row', async () => {
    repository.update.mockResolvedValue(null);

    const error: unknown = await service
      .update(MISSING_ID, { done: true })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(NotFoundException);
    expect((error as NotFoundException).message).toBe(
      `Todo ${MISSING_ID} not found`,
    );
  });

  it('removes the to-do', async () => {
    repository.remove.mockResolvedValue(true);

    await expect(service.remove(TODO.id)).resolves.toBeUndefined();
    expect(repository.remove).toHaveBeenCalledWith(TODO.id);
  });

  it('throws NotFoundException "Todo <id> not found" when remove finds no row', async () => {
    repository.remove.mockResolvedValue(false);

    const error: unknown = await service
      .remove(MISSING_ID)
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(NotFoundException);
    expect((error as NotFoundException).message).toBe(
      `Todo ${MISSING_ID} not found`,
    );
  });
});
