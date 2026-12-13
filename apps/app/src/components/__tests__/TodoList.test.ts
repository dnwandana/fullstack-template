import { beforeEach, describe, expect, it, vi } from "vitest"
import { nextTick, ref } from "vue"
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils"
import { ApiError } from "@/api/http"
import type { Todo } from "@/api/todos"
import type { AddResult } from "@/composables/useTodos"
import TodoList from "@/components/TodoList.vue"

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

function makeState() {
  return {
    todos: ref<Todo[]>([first, second]),
    loading: ref(false),
    creating: ref(false),
    busyIds: ref(new Set<string>()),
    error: ref<ApiError | null>(null),
    load: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
    add: vi.fn<(title: string) => Promise<AddResult>>().mockResolvedValue("created"),
    toggle: vi.fn<(todo: Todo) => Promise<void>>().mockResolvedValue(undefined),
    remove: vi.fn<(todo: Todo) => Promise<void>>().mockResolvedValue(undefined),
  }
}

const holder = vi.hoisted(() => ({ state: undefined as unknown }))

// The real client throws at load without VITE_API_BASE_URL. The page never reaches it.
vi.mock("@/api/client", () => ({ api: {}, REQUEST_TIMEOUT_MS: 10_000 }))
vi.mock("@/composables/useTodos", () => ({ useTodos: () => holder.state }))

let state: ReturnType<typeof makeState>

beforeEach(() => {
  state = makeState()
  holder.state = state
})

function addButton(wrapper: VueWrapper) {
  const button = wrapper.findAll("button").find((b) => b.text() === "Add")
  if (!button) throw new Error("no Add button")
  return button
}

function titleInput(wrapper: VueWrapper) {
  return wrapper.get('input[aria-label="New to-do title"]')
}

describe("TodoList", () => {
  it("shows the card title and loads the list on mount", () => {
    const wrapper = mount(TodoList)
    expect(wrapper.text()).toContain("Todos")
    expect(state.load).toHaveBeenCalledOnce()
  })

  it("passes the raw draft to add on Enter", async () => {
    const wrapper = mount(TodoList)
    await titleInput(wrapper).setValue("  Buy bread  ")
    await titleInput(wrapper).trigger("keydown.enter")
    expect(state.add).toHaveBeenCalledWith("  Buy bread  ")
  })

  it("adds the title on a click on Add", async () => {
    const wrapper = mount(TodoList)
    await titleInput(wrapper).setValue("Buy bread")
    await addButton(wrapper).trigger("click")
    expect(state.add).toHaveBeenCalledWith("Buy bread")
  })

  it("keeps a whitespace-only draft and the input valid when add skips it", async () => {
    state.add.mockResolvedValue("skipped")
    const wrapper = mount(TodoList)
    await titleInput(wrapper).setValue("   ")
    await titleInput(wrapper).trigger("keydown.enter")
    await addButton(wrapper).trigger("click")
    await flushPromises()
    expect(state.add).toHaveBeenCalledWith("   ")
    expect((titleInput(wrapper).element as HTMLInputElement).value).toBe("   ")
    expect(titleInput(wrapper).attributes("aria-invalid")).toBeUndefined()
  })

  it("disables Add while a create runs", async () => {
    const wrapper = mount(TodoList)
    expect(addButton(wrapper).attributes("disabled")).toBeUndefined()
    state.creating.value = true
    await nextTick()
    expect(addButton(wrapper).attributes("disabled")).toBeDefined()
  })

  it("toggles a row from its checkbox", async () => {
    const wrapper = mount(TodoList)
    await wrapper.get('[role="checkbox"][aria-label="Mark Buy milk as done"]').trigger("click")
    expect(state.toggle).toHaveBeenCalledWith(first)
  })

  it("removes a row from its delete button", async () => {
    const wrapper = mount(TodoList)
    await wrapper.get('button[aria-label="Delete Walk the dog"]').trigger("click")
    expect(state.remove).toHaveBeenCalledWith(second)
  })

  it("gives each row control an aria-label", () => {
    const wrapper = mount(TodoList)
    expect(wrapper.findAll('[role="checkbox"][aria-label]')).toHaveLength(2)
    expect(wrapper.findAll('button[aria-label^="Delete "]')).toHaveLength(2)
  })

  it("disables the controls of a busy row", async () => {
    const wrapper = mount(TodoList)
    state.busyIds.value = new Set([first.id])
    await nextTick()
    expect(wrapper.get('button[aria-label="Delete Buy milk"]').attributes("disabled")).toBeDefined()
    expect(
      wrapper.get('button[aria-label="Delete Walk the dog"]').attributes("disabled"),
    ).toBeUndefined()
  })

  it("shows the footer counts", () => {
    const wrapper = mount(TodoList)
    expect(wrapper.text()).toContain("2 items · 1 done")
  })

  it("shows the error with role alert and the requestId", async () => {
    const wrapper = mount(TodoList)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    state.error.value = new ApiError("Cannot reach the API", { requestId: "req-42" })
    await nextTick()
    const alert = wrapper.get('[role="alert"]')
    expect(alert.text()).toContain("Cannot reach the API")
    expect(alert.text()).toContain("req-42")
  })

  it("clears the draft when the add succeeds, also while another error shows", async () => {
    const wrapper = mount(TodoList)
    state.error.value = new ApiError("Cannot reach the API")
    await titleInput(wrapper).setValue("Buy bread")
    await addButton(wrapper).trigger("click")
    await flushPromises()
    expect((titleInput(wrapper).element as HTMLInputElement).value).toBe("")
  })

  it("keeps the draft and marks the input invalid when the add fails", async () => {
    state.add.mockResolvedValueOnce("failed")
    const wrapper = mount(TodoList)
    await titleInput(wrapper).setValue("Buy bread")
    await addButton(wrapper).trigger("click")
    await flushPromises()
    expect((titleInput(wrapper).element as HTMLInputElement).value).toBe("Buy bread")
    expect(titleInput(wrapper).attributes("aria-invalid")).toBe("true")
    await titleInput(wrapper).setValue("Buy bread!")
    expect(titleInput(wrapper).attributes("aria-invalid")).toBeUndefined()
  })

  it("does not submit on the Enter of an IME composition", async () => {
    const wrapper = mount(TodoList)
    await titleInput(wrapper).setValue("Buy bread")
    await titleInput(wrapper).trigger("keydown.enter", { isComposing: true })
    expect(state.add).not.toHaveBeenCalled()
  })

  it("links the input to the error alert", async () => {
    const wrapper = mount(TodoList)
    expect(titleInput(wrapper).attributes("aria-describedby")).toBeUndefined()
    state.error.value = new ApiError("Cannot reach the API")
    await nextTick()
    const id = titleInput(wrapper).attributes("aria-describedby")
    expect(id).toBeDefined()
    expect(wrapper.get('[role="alert"]').attributes("id")).toBe(id)
  })

  it("shows the load state and disables Add while the list loads", async () => {
    state.todos.value = []
    state.loading.value = true
    const wrapper = mount(TodoList)
    expect(wrapper.get("ul").attributes("aria-busy")).toBe("true")
    expect(wrapper.text()).toContain("Loading…")
    expect(wrapper.text()).not.toContain("0 items")
    expect(addButton(wrapper).attributes("disabled")).toBeDefined()
  })

  it("an Enter during a load keeps the input valid", async () => {
    state.loading.value = true
    state.add.mockResolvedValueOnce("skipped")
    const wrapper = mount(TodoList)
    await titleInput(wrapper).setValue("Buy bread")
    await titleInput(wrapper).trigger("keydown.enter")
    await flushPromises()
    expect(state.add).toHaveBeenCalledWith("Buy bread")
    expect((titleInput(wrapper).element as HTMLInputElement).value).toBe("Buy bread")
    expect(titleInput(wrapper).attributes("aria-invalid")).toBeUndefined()
  })
})
