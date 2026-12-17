import { Module } from '@nestjs/common';
import { TodosController } from './todos.controller.js';
import { todosRepositoryProvider } from './todos.repository.provider.js';
import { TodosQueueWhenEnabled } from './todos.queue-when-enabled.js';
import { TodosService } from './todos.service.js';

@Module({
  imports: [TodosQueueWhenEnabled],
  controllers: [TodosController],
  providers: [TodosService, todosRepositoryProvider],
})
export class TodosModule {}
