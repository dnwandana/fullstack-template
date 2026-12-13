// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type * as TodosApi from "@/api/todos"
import type * as HttpApi from "@/api/http"

const todo = {
  id: "0b7c5a52-6f1e-4d3a-9c1b-2a4e5f6a7b8c",
  title: "Buy milk",
  done: false,
  createdAt: "2026-12-13T10:00:00.000Z",
  updatedAt: "2026-12-13T10:00:00.000Z",
}

let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>
let mod: typeof TodosApi
let http: typeof HttpApi

beforeEach(async () => {
  vi.stubEnv("VITE_API_BASE_URL", "http://api.test")
  fetchMock = vi.fn<typeof fetch>()
  vi.stubGlobal("fetch", fetchMock)
  mod = await import("@/api/todos")
  http = await import("@/api/http")
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
})

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  })
}

function sentRequest(): Request {
  return fetchMock.mock.calls[0]?.[0] as Request
}

async function failure(promise: Promise<unknown>): Promise<HttpApi.ApiError> {
  const error = await promise.then(
    () => {
      throw new Error("expected a rejection")
    },
    (reason: unknown) => reason,
  )
  expect(error).toBeInstanceOf(http.ApiError)
  return error as HttpApi.ApiError
}

describe("to-do calls", () => {
  it("listTodos sends GET /v1/todos and returns the items", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { items: [todo] }))
    await expect(mod.listTodos()).resolves.toEqual([todo])
    expect(sentRequest().method).toBe("GET")
    expect(sentRequest().url).toBe("http://api.test/v1/todos")
  })

  it("createTodo sends POST /v1/todos with the title", async () => {
    fetchMock.mockResolvedValueOnce(json(201, todo))
    await expect(mod.createTodo("Buy milk")).resolves.toEqual(todo)
    expect(sentRequest().method).toBe("POST")
    await expect(sentRequest().json()).resolves.toEqual({ title: "Buy milk" })
  })

  it("updateTodo sends PATCH /v1/todos/:id with the changes", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { ...todo, done: true }))
    await expect(mod.updateTodo(todo.id, { done: true })).resolves.toEqual({ ...todo, done: true })
    expect(sentRequest().method).toBe("PATCH")
    expect(sentRequest().url).toBe(`http://api.test/v1/todos/${todo.id}`)
    await expect(sentRequest().json()).resolves.toEqual({ done: true })
  })

  it("deleteTodo sends DELETE /v1/todos/:id and accepts 204", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    await expect(mod.deleteTodo(todo.id)).resolves.toBeUndefined()
    expect(sentRequest().method).toBe("DELETE")
  })
})

describe("error mapping", () => {
  it("uses the string message and the requestId of a JSON error body", async () => {
    fetchMock.mockResolvedValueOnce(
      json(404, {
        statusCode: 404,
        error: "Not Found",
        message: `Todo ${todo.id} not found`,
        requestId: "req-1",
      }),
    )
    const error = await failure(mod.deleteTodo(todo.id))
    expect(error.message).toBe(`Todo ${todo.id} not found`)
    expect(error.status).toBe(404)
    expect(error.requestId).toBe("req-1")
  })

  it("joins a string-array message with '; '", async () => {
    fetchMock.mockResolvedValueOnce(
      json(400, {
        statusCode: 400,
        error: "Bad Request",
        message: ["title: Too small", "done: Expected boolean"],
        requestId: "req-2",
      }),
    )
    const error = await failure(mod.createTodo("x"))
    expect(error.message).toBe("title: Too small; done: Expected boolean")
    expect(error.status).toBe(400)
  })

  it.each([
    ["listTodos", () => mod.listTodos(), 200],
    ["createTodo", () => mod.createTodo("x"), 201],
    ["updateTodo", () => mod.updateTodo(todo.id, { done: true }), 200],
  ] as const)("%s rejects a 2xx answer with no body", async (_name, run, status) => {
    fetchMock.mockResolvedValueOnce(
      new Response(null, { status, headers: { "Content-Length": "0", "X-Request-Id": "edge-2" } }),
    )
    const error = await failure(run())
    expect(error.message).toBe(`Cannot reach the API (HTTP ${status})`)
    expect(error.status).toBe(status)
    expect(error.requestId).toBe("edge-2")
  })

  it.each([[""], [[]]])("uses the HTTP fallback for the empty message %j", async (message) => {
    fetchMock.mockResolvedValueOnce(json(400, { statusCode: 400, message }))
    const error = await failure(mod.createTodo("x"))
    expect(error.message).toBe("Cannot reach the API (HTTP 400)")
  })

  it("maps an HTML 502 page to 'Cannot reach the API (HTTP 502)'", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("<html><body><h1>502 Bad Gateway</h1></body></html>", {
        status: 502,
        headers: { "Content-Type": "text/html", "X-Request-Id": "edge-1" },
      }),
    )
    const error = await failure(mod.listTodos())
    expect(error.message).toBe("Cannot reach the API (HTTP 502)")
    expect(error.message).not.toContain("undefined")
    expect(error.status).toBe(502)
    expect(error.requestId).toBe("edge-1")
  })

  it("maps a 200 HTML answer to 'Cannot reach the API' with no status", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('<!doctype html><html><body><div id="app"></div></body></html>', {
        status: 200,
        headers: { "Content-Type": "text/html" },
      }),
    )
    const error = await failure(mod.listTodos())
    expect(error.message).toBe("Cannot reach the API")
    expect(error.status).toBeUndefined()
  })

  it("maps a network TypeError to 'Cannot reach the API'", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"))
    const error = await failure(mod.listTodos())
    expect(error.message).toBe("Cannot reach the API")
    expect(error.status).toBeUndefined()
  })

  it("maps a timeout to 'Cannot reach the API'", async () => {
    fetchMock.mockRejectedValueOnce(
      new DOMException("The operation was aborted due to timeout", "TimeoutError"),
    )
    const error = await failure(mod.listTodos())
    expect(error.message).toBe("Cannot reach the API")
  })

  it("takes the requestId from the X-Request-Id header when the body has none", async () => {
    fetchMock.mockResolvedValueOnce(
      json(
        500,
        { statusCode: 500, error: "Internal Server Error", message: "Internal server error" },
        { "X-Request-Id": "hdr-1" },
      ),
    )
    const error = await failure(mod.listTodos())
    expect(error.message).toBe("Internal server error")
    expect(error.requestId).toBe("hdr-1")
  })

  it("prefers the requestId of the body over the header", async () => {
    fetchMock.mockResolvedValueOnce(
      json(
        500,
        {
          statusCode: 500,
          error: "Internal Server Error",
          message: "Internal server error",
          requestId: "body-1",
        },
        { "X-Request-Id": "hdr-1" },
      ),
    )
    const error = await failure(mod.listTodos())
    expect(error.requestId).toBe("body-1")
  })
})
