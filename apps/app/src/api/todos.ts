import { api } from "./client"
import { call, callWithBody } from "./http"
import type { components } from "./schema"

export type Todo = components["schemas"]["Todo"]

export async function listTodos(): Promise<Todo[]> {
  const data = await callWithBody(() => api.GET("/v1/todos"))
  return data.items
}

export async function createTodo(title: string): Promise<Todo> {
  return callWithBody(() => api.POST("/v1/todos", { body: { title } }))
}

export async function updateTodo(
  id: string,
  changes: { title?: string; done?: boolean },
): Promise<Todo> {
  return callWithBody(() =>
    api.PATCH("/v1/todos/{id}", { params: { path: { id } }, body: changes }),
  )
}

export async function deleteTodo(id: string): Promise<void> {
  await call(() => api.DELETE("/v1/todos/{id}", { params: { path: { id } } }))
}
