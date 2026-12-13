import { beforeEach, describe, expect, it, vi } from "vitest"
import type * as TodosApi from "@/api/todos"
import { ApiError, createTodo, deleteTodo, listTodos, updateTodo, type Todo } from "@/api/todos"
import { useTodos } from "@/composables/useTodos"

// The real client throws at load without VITE_API_BASE_URL. The composable never reaches it.
vi.mock("@/api/client", () => ({ api: {}, REQUEST_TIMEOUT_MS: 10_000 }))
vi.mock("@/api/todos", async (importOriginal) => ({
  ...(await importOriginal<typeof TodosApi>()),
  listTodos: vi.fn<typeof TodosApi.listTodos>(),
  createTodo: vi.fn<typeof TodosApi.createTodo>(),
  updateTodo: vi.fn<typeof TodosApi.updateTodo>(),
  deleteTodo: vi.fn<typeof TodosApi.deleteTodo>(),
}))

const first: Todo = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Buy milk",
  done: false,
  createdAt: "2026-12-13T10:00:00.000Z",
  updatedAt: "2026-12-13T10:00:00.000Z",
}
const second: Todo = {
  id: "22222222-2222-4222-8222-222222222222",
  title: "Walk the dog",
  done: true,
  createdAt: "2026-12-13T09:00:00.000Z",
  updatedAt: "2026-12-13T09:30:00.000Z",
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function loaded() {
  vi.mocked(listTodos).mockResolvedValueOnce([first, second])
  const state = useTodos()
  await state.load()
  return state
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe("useTodos", () => {
  it("load fills todos and sets loading during the call", async () => {
    const pending = deferred<Todo[]>()
    vi.mocked(listTodos).mockReturnValueOnce(pending.promise)
    const { todos, loading, load } = useTodos()

    const running = load()
    expect(loading.value).toBe(true)
    pending.resolve([first, second])
    await running

    expect(loading.value).toBe(false)
    expect(todos.value).toEqual([first, second])
  })

  it("load sets error when the call fails", async () => {
    vi.mocked(listTodos).mockRejectedValueOnce(new ApiError("Cannot reach the API"))
    const { error, load } = useTodos()
    await load()
    expect(error.value?.message).toBe("Cannot reach the API")
  })

  it("add trims the title, prepends the returned todo and sets creating during the call", async () => {
    const created: Todo = { ...first, id: "33333333-3333-4333-8333-333333333333", title: "New" }
    const pending = deferred<Todo>()
    vi.mocked(createTodo).mockReturnValueOnce(pending.promise)
    const { todos, creating, add } = await loaded()

    const running = add("  New  ")
    expect(creating.value).toBe(true)
    pending.resolve(created)
    await running

    expect(createTodo).toHaveBeenCalledWith("New")
    expect(creating.value).toBe(false)
    expect(todos.value).toEqual([created, first, second])
  })

  it("add returns true after a create and false when the create fails", async () => {
    const created: Todo = { ...first, id: "33333333-3333-4333-8333-333333333333" }
    vi.mocked(createTodo).mockResolvedValueOnce(created)
    vi.mocked(createTodo).mockRejectedValueOnce(new ApiError("Cannot reach the API"))
    const { add } = await loaded()
    await expect(add("Buy bread")).resolves.toBe(true)
    await expect(add("Buy bread")).resolves.toBe(false)
    await expect(add("   ")).resolves.toBe(false)
  })

  it("add sends nothing while the list loads, so the load cannot drop the new row", async () => {
    const pending = deferred<Todo[]>()
    vi.mocked(listTodos).mockReturnValueOnce(pending.promise)
    const { add, load } = useTodos()
    const running = load()
    await expect(add("Buy bread")).resolves.toBe(false)
    expect(createTodo).not.toHaveBeenCalled()
    pending.resolve([first])
    await running
  })

  it("add sends nothing for a whitespace-only title", async () => {
    const { add } = await loaded()
    await add("   ")
    expect(createTodo).not.toHaveBeenCalled()
  })

  it.each(["a\u0000b", "a\u0001b", "a\tb", "a\u007Fb"])(
    "add sends nothing and sets an error for the control character in %j",
    async (title) => {
      const { add, error } = await loaded()
      await add(title)
      expect(createTodo).not.toHaveBeenCalled()
      expect(error.value).toBeInstanceOf(ApiError)
      expect(error.value?.message).toBe("The title has a control character. Remove it.")
    },
  )

  it("toggle replaces the row and marks it busy during the call", async () => {
    const updated: Todo = { ...first, done: true, updatedAt: "2026-12-13T11:00:00.000Z" }
    const pending = deferred<Todo>()
    vi.mocked(updateTodo).mockReturnValueOnce(pending.promise)
    const { todos, busyIds, toggle } = await loaded()

    const running = toggle(first)
    expect(busyIds.value.has(first.id)).toBe(true)
    pending.resolve(updated)
    await running

    expect(updateTodo).toHaveBeenCalledWith(first.id, { done: true })
    expect(busyIds.value.has(first.id)).toBe(false)
    expect(todos.value).toEqual([updated, second])
  })

  it("remove drops the row and marks it busy during the call", async () => {
    const pending = deferred<void>()
    vi.mocked(deleteTodo).mockReturnValueOnce(pending.promise)
    const { todos, busyIds, remove } = await loaded()

    const running = remove(second)
    expect(busyIds.value.has(second.id)).toBe(true)
    pending.resolve()
    await running

    expect(deleteTodo).toHaveBeenCalledWith(second.id)
    expect(busyIds.value.has(second.id)).toBe(false)
    expect(todos.value).toEqual([first])
  })

  it("a 404 on toggle drops the row and sets no error", async () => {
    vi.mocked(updateTodo).mockRejectedValueOnce(
      new ApiError(`Todo ${first.id} not found`, { status: 404, requestId: "req-1" }),
    )
    const { todos, error, toggle } = await loaded()
    await toggle(first)
    expect(todos.value).toEqual([second])
    expect(error.value).toBeNull()
  })

  it("a 404 on remove drops the row and sets no error", async () => {
    vi.mocked(deleteTodo).mockRejectedValueOnce(
      new ApiError(`Todo ${second.id} not found`, { status: 404, requestId: "req-2" }),
    )
    const { todos, error, remove } = await loaded()
    await remove(second)
    expect(todos.value).toEqual([first])
    expect(error.value).toBeNull()
  })

  it("another error keeps the row, sets error and clears busy", async () => {
    const failure = new ApiError("Internal server error", { status: 500, requestId: "req-3" })
    vi.mocked(updateTodo).mockRejectedValueOnce(failure)
    const { todos, error, busyIds, toggle } = await loaded()
    await toggle(first)
    expect(todos.value).toEqual([first, second])
    expect(error.value).toBe(failure)
    expect(busyIds.value.size).toBe(0)
  })

  it("an add failure sets error and clears creating", async () => {
    const failure = new ApiError("Cannot reach the API")
    vi.mocked(createTodo).mockRejectedValueOnce(failure)
    const { todos, creating, error, add } = await loaded()
    await add("New")
    expect(error.value).toBe(failure)
    expect(creating.value).toBe(false)
    expect(todos.value).toEqual([first, second])
  })
})
