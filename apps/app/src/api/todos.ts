import { api } from "./client"
import type { components } from "./schema"

export type Todo = components["schemas"]["Todo"]

export class ApiError extends Error {
  readonly requestId?: string
  readonly status?: number

  constructor(message: string, options: { status?: number; requestId?: string } = {}) {
    super(message)
    this.name = "ApiError"
    this.status = options.status
    this.requestId = options.requestId
  }
}

const UNREACHABLE = "Cannot reach the API"

interface Result<T> {
  data?: T
  error?: unknown
  response: Response
}

function messageOf(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined
  const message = (error as { message?: unknown }).message
  const text =
    Array.isArray(message) && message.every((part) => typeof part === "string")
      ? message.join("; ")
      : message
  // An empty message tells the user nothing, so the caller uses the HTTP fallback.
  return typeof text === "string" && text !== "" ? text : undefined
}

function requestIdOf(error: unknown, response: Response): string | undefined {
  if (typeof error === "object" && error !== null) {
    const id = (error as { requestId?: unknown }).requestId
    if (typeof id === "string") return id
  }
  return response.headers.get("X-Request-Id") ?? undefined
}

/** Runs one API call and turns every failure into an ApiError. */
async function call<T>(run: () => Promise<Result<T>>): Promise<Result<T>> {
  let result: Result<T>
  try {
    result = await run()
  } catch {
    throw new ApiError(UNREACHABLE)
  }
  const { error, response } = result
  if (error !== undefined || !response.ok) {
    throw new ApiError(messageOf(error) ?? `${UNREACHABLE} (HTTP ${response.status})`, {
      status: response.status,
      requestId: requestIdOf(error, response),
    })
  }
  return result
}

/** Runs one API call that must return a body. */
async function callWithBody<T>(run: () => Promise<Result<T>>): Promise<T> {
  const { data, response } = await call(run)
  // A proxy can answer 2xx with an empty body. That is a failure, not a missing value.
  if (data === undefined) {
    throw new ApiError(`${UNREACHABLE} (HTTP ${response.status})`, {
      status: response.status,
      requestId: requestIdOf(undefined, response),
    })
  }
  return data
}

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
