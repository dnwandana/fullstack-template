import { ref, type Ref } from "vue"
import { ApiError } from "@/api/http"
import { createTodo, deleteTodo, listTodos, updateTodo, type Todo } from "@/api/todos"

export type AddResult = "created" | "skipped" | "failed"

export function useTodos(): {
  todos: Readonly<Ref<Todo[]>>
  loading: Readonly<Ref<boolean>>
  creating: Readonly<Ref<boolean>>
  busyIds: Readonly<Ref<Set<string>>>
  error: Readonly<Ref<ApiError | null>>
  load(): Promise<void>
  add(title: string): Promise<AddResult>
  toggle(todo: Todo): Promise<void>
  remove(todo: Todo): Promise<void>
} {
  const todos = ref<Todo[]>([])
  const loading = ref(false)
  const creating = ref(false)
  const busyIds = ref<Set<string>>(new Set())
  const error = ref<ApiError | null>(null)

  function toApiError(cause: unknown): ApiError {
    return cause instanceof ApiError ? cause : new ApiError("Unexpected error")
  }

  function setBusy(id: string, busy: boolean): void {
    const next = new Set(busyIds.value)
    if (busy) next.add(id)
    else next.delete(id)
    busyIds.value = next
  }

  function dropRow(id: string): void {
    todos.value = todos.value.filter((item) => item.id !== id)
  }

  // Runs a write on one row. A 404 means the row is gone, so mutateRow drops the row and sets no error.
  async function mutateRow(id: string, action: () => Promise<void>): Promise<void> {
    error.value = null
    setBusy(id, true)
    try {
      await action()
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 404) dropRow(id)
      else error.value = toApiError(cause)
    } finally {
      setBusy(id, false)
    }
  }

  async function load(): Promise<void> {
    error.value = null
    loading.value = true
    try {
      todos.value = await listTodos()
    } catch (cause) {
      error.value = toApiError(cause)
    } finally {
      loading.value = false
    }
  }

  /** Returns "created" after the create, "failed" when the call fails, and "skipped" when it sends nothing. The caller clears its draft only on "created". */
  async function add(title: string): Promise<AddResult> {
    const trimmed = title.trim()
    // A load that runs now could replace the list and drop the new row, so wait for it.
    if (trimmed === "" || creating.value || loading.value) return "skipped"
    error.value = null
    creating.value = true
    try {
      const created = await createTodo(trimmed)
      todos.value = [created, ...todos.value]
      return "created"
    } catch (cause) {
      error.value = toApiError(cause)
      return "failed"
    } finally {
      creating.value = false
    }
  }

  function toggle(todo: Todo): Promise<void> {
    return mutateRow(todo.id, async () => {
      const updated = await updateTodo(todo.id, { done: !todo.done })
      todos.value = todos.value.map((item) => (item.id === updated.id ? updated : item))
    })
  }

  function remove(todo: Todo): Promise<void> {
    return mutateRow(todo.id, async () => {
      await deleteTodo(todo.id)
      dropRow(todo.id)
    })
  }

  return {
    todos,
    loading,
    creating,
    busyIds,
    error,
    load,
    add,
    toggle,
    remove,
  }
}
