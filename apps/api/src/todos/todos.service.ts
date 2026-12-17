import {
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { TodosRepository } from './todos.repository.js';
import { jobIdFor, TODO_CREATED_JOB, TODOS_QUEUE } from './todos.queue.js';
import type {
  CreateTodo,
  Todo,
  TodoList,
  UpdateTodo,
} from './todos.schemas.js';

export const LIST_LIMIT = 100;
export const ENQUEUE_TIMEOUT_MS = 2000;

@Injectable()
export class TodosService {
  private readonly logger = new Logger(TodosService.name);

  constructor(
    private readonly repository: TodosRepository,
    @Optional() @InjectQueue(TODOS_QUEUE) private readonly queue?: Queue,
  ) {}

  async list(): Promise<TodoList> {
    return { items: await this.repository.list(LIST_LIMIT) };
  }

  async create(input: CreateTodo): Promise<Todo> {
    const todo = await this.repository.insert(input);
    await this.enqueueCreated(todo.id);
    return todo;
  }

  async update(id: string, changes: UpdateTodo): Promise<Todo> {
    const todo = await this.repository.update(id, changes);
    if (!todo) {
      throw new NotFoundException(`Todo ${id} not found`);
    }
    return todo;
  }

  async remove(id: string): Promise<void> {
    const removed = await this.repository.remove(id);
    if (!removed) {
      throw new NotFoundException(`Todo ${id} not found`);
    }
  }

  /**
   * Enqueues todo.created and never throws: the row already exists, so the caller still gets
   * the to-do. Keep the race: when Redis is down since the API started, `add()` waits for the
   * `ready` event and sends no command, so the ioredis `commandTimeout` never starts a timer.
   */
  private async enqueueCreated(todoId: string): Promise<void> {
    // QUEUE_ENABLED=false removes the queue. The row exists, so create still answers 201.
    if (this.queue === undefined) {
      return;
    }
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () =>
          reject(new Error(`Enqueue timed out after ${ENQUEUE_TIMEOUT_MS} ms`)),
        ENQUEUE_TIMEOUT_MS,
      );
    });
    try {
      await Promise.race([
        this.queue.add(
          TODO_CREATED_JOB,
          { todoId },
          { jobId: jobIdFor(todoId) },
        ),
        timeout,
      ]);
    } catch (error) {
      // The job is lost. The README names the transactional outbox as the fix.
      this.logger.error({
        msg: 'Cannot enqueue todo.created',
        todoId,
        errorName: error instanceof Error ? error.name : 'Unknown',
        errorMessage: error instanceof Error ? error.message : String(error),
      });
    } finally {
      clearTimeout(timer);
    }
  }
}
