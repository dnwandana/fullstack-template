import { STATUS_CODES } from 'node:http';
import {
  applyDecorators,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiResponse, ApiTags } from '@nestjs/swagger';
import { httpErrorSchema } from '../common/http-error.schema.js';
import {
  createTodoSchema,
  todoIdSchema,
  todoListSchema,
  todoSchema,
  updateTodoSchema,
  type CreateTodo,
  type Todo,
  type TodoList,
  type UpdateTodo,
} from './todos.schemas.js';
import { TodosService } from './todos.service.js';

/** Documents each error status with the one error body that the exception filter writes. */
function ApiErrorResponses(...statuses: number[]) {
  return applyDecorators(
    ...statuses.map((status) =>
      ApiResponse({
        status,
        description: STATUS_CODES[status],
        standardSchema: httpErrorSchema,
      }),
    ),
  );
}

@ApiTags('todos')
@Controller('todos')
export class TodosController {
  constructor(private readonly todos: TodosService) {}

  @Get()
  @ApiResponse({
    status: 200,
    description: 'The newest to-dos, at most 100',
    standardSchema: todoListSchema,
  })
  @ApiErrorResponses(429, 500)
  list(): Promise<TodoList> {
    return this.todos.list();
  }

  @Post()
  @ApiResponse({
    status: 201,
    description: 'The created to-do',
    standardSchema: todoSchema,
  })
  @ApiErrorResponses(400, 413, 429, 500)
  create(@Body({ schema: createTodoSchema }) body: CreateTodo): Promise<Todo> {
    return this.todos.create(body);
  }

  @Patch(':id')
  @ApiResponse({
    status: 200,
    description: 'The changed to-do',
    standardSchema: todoSchema,
  })
  @ApiErrorResponses(400, 404, 413, 429, 500)
  update(
    @Param('id', { schema: todoIdSchema }) id: string,
    @Body({ schema: updateTodoSchema }) body: UpdateTodo,
  ): Promise<Todo> {
    return this.todos.update(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiResponse({ status: 204, description: 'The to-do is deleted' })
  @ApiErrorResponses(400, 404, 429, 500)
  remove(@Param('id', { schema: todoIdSchema }) id: string): Promise<void> {
    return this.todos.remove(id);
  }
}
