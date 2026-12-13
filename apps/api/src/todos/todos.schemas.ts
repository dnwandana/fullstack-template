import { z } from 'zod';

// PostgreSQL refuses U+0000 in text, so without this rule a hostile title gives a 500.
// oxlint-disable-next-line no-control-regex -- the control characters are the rule.
const NO_CONTROL_CHARACTERS = /^[^\u0000-\u001F\u007F]*$/;

const titleSchema = z
  .string()
  .trim()
  .min(1)
  .max(255)
  .regex(NO_CONTROL_CHARACTERS, 'Title must not contain control characters');

export const todoSchema = z
  .object({
    id: z.uuid(),
    title: z.string(),
    done: z.boolean(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: 'Todo' });

export const todoListSchema = z.object({ items: z.array(todoSchema) });

export const createTodoSchema = z.strictObject({ title: titleSchema });

export const updateTodoSchema = z
  .strictObject({
    title: titleSchema.optional(),
    done: z.boolean().optional(),
  })
  .refine((changes) => Object.keys(changes).length > 0, 'Nothing to update');

export const todoIdSchema = z.uuid();

export type Todo = z.infer<typeof todoSchema>;
export type TodoList = z.infer<typeof todoListSchema>;
export type CreateTodo = z.infer<typeof createTodoSchema>;
export type UpdateTodo = z.infer<typeof updateTodoSchema>;
