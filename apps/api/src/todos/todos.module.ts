import { Module } from '@nestjs/common';
import { TodosController } from './todos.controller.js';
import { TodosRepository } from './todos.repository.js';
import { TodosQueueModule } from './todos.queue.js';
import { TodosService } from './todos.service.js';

@Module({
  imports: [TodosQueueModule],
  controllers: [TodosController],
  providers: [TodosService, TodosRepository],
})
export class TodosModule {}
