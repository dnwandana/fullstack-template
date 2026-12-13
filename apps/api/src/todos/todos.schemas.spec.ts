import { describe, expect, expectTypeOf, it } from 'vitest';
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

const TODO_ID = '3f1c9a1e-2b7d-4c8e-9f00-1a2b3c4d5e6f';

describe('createTodoSchema', () => {
  it('returns the trimmed title', () => {
    expect(createTodoSchema.parse({ title: '  Buy milk  ' })).toEqual({
      title: 'Buy milk',
    });
  });

  it.each([
    ['an empty', ''],
    ['a whitespace-only', '   '],
    ['a U+0000', 'a\u0000b'],
    ['a U+001F', 'a\u001fb'],
    ['a U+007F', 'a\u007fb'],
  ])('refuses %s title', (_case, title) => {
    expect(createTodoSchema.safeParse({ title }).success).toBe(false);
  });

  it('accepts 255 characters and refuses 256', () => {
    expect(createTodoSchema.safeParse({ title: 'a'.repeat(255) }).success).toBe(
      true,
    );
    expect(createTodoSchema.safeParse({ title: 'a'.repeat(256) }).success).toBe(
      false,
    );
  });

  it('refuses an unknown key', () => {
    expect(
      createTodoSchema.safeParse({ title: 'Buy milk', extra: 1 }).success,
    ).toBe(false);
  });

  it('refuses a missing title', () => {
    expect(createTodoSchema.safeParse({}).success).toBe(false);
  });
});

describe('updateTodoSchema', () => {
  it('refuses {} with "Nothing to update"', () => {
    const result = updateTodoSchema.safeParse({});
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toContain(
      'Nothing to update',
    );
  });

  it('accepts one key and trims the title', () => {
    expect(updateTodoSchema.parse({ done: true })).toEqual({ done: true });
    expect(updateTodoSchema.parse({ title: '  New title  ' })).toEqual({
      title: 'New title',
    });
  });

  it('applies the title rules', () => {
    expect(updateTodoSchema.safeParse({ title: '   ' }).success).toBe(false);
    expect(updateTodoSchema.safeParse({ title: 'a\u0000b' }).success).toBe(
      false,
    );
    expect(updateTodoSchema.safeParse({ title: 'a'.repeat(256) }).success).toBe(
      false,
    );
  });

  it('refuses an unknown key and a null value', () => {
    expect(updateTodoSchema.safeParse({ done: true, extra: 1 }).success).toBe(
      false,
    );
    expect(updateTodoSchema.safeParse({ done: null }).success).toBe(false);
  });
});

describe('the title rule message', () => {
  it.each([
    ['createTodoSchema', createTodoSchema],
    ['updateTodoSchema', updateTodoSchema],
  ] as const)('%s names the control character rule', (_name, schema) => {
    const result = schema.safeParse({ title: 'a\u0000b' });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      'Title must not contain control characters',
    ]);
  });
});

describe('todoIdSchema', () => {
  it('accepts a UUID', () => {
    expect(todoIdSchema.safeParse(TODO_ID).success).toBe(true);
  });

  it('refuses "123"', () => {
    expect(todoIdSchema.safeParse('123').success).toBe(false);
  });
});

describe('todoSchema and todoListSchema', () => {
  const todo = {
    id: TODO_ID,
    title: 'Buy milk',
    done: false,
    createdAt: '2026-12-13T10:00:00.000Z',
    updatedAt: '2026-12-13T10:00:00.000Z',
  };

  it('accept the wire shape', () => {
    expect(todoSchema.parse(todo)).toEqual(todo);
    expect(todoListSchema.parse({ items: [todo] })).toEqual({ items: [todo] });
  });

  it('refuse a date that is not ISO 8601', () => {
    expect(
      todoSchema.safeParse({ ...todo, createdAt: '13/12/2026' }).success,
    ).toBe(false);
  });
});

describe('types', () => {
  it('match the interface contract', () => {
    expectTypeOf<Todo>().toEqualTypeOf<{
      id: string;
      title: string;
      done: boolean;
      createdAt: string;
      updatedAt: string;
    }>();
    expectTypeOf<TodoList>().toEqualTypeOf<{ items: Todo[] }>();
    expectTypeOf<CreateTodo>().toEqualTypeOf<{ title: string }>();
    expectTypeOf<UpdateTodo>().toEqualTypeOf<{
      title?: string;
      done?: boolean;
    }>();
  });
});
