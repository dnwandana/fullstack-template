import { Module } from '@nestjs/common';
import { TodoProcessor } from '../todos/todos.processor.js';
import { TodosQueueModule } from '../todos/todos.queue.js';

/** Holds the todos processor and its queue, so that one ConditionalModule removes both. */
@Module({ imports: [TodosQueueModule], providers: [TodoProcessor] })
export class TodosWorkerModule {}
