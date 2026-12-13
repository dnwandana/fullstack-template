import { describe, expect, it, vi } from "vitest"
import { mount } from "@vue/test-utils"
import App from "@/App.vue"

vi.mock("@/components/TodoList.vue", async () => {
  const { defineComponent, h } = await import("vue")
  return {
    default: defineComponent({
      name: "TodoList",
      render: () => h("section", { id: "todo-list-stub" }),
    }),
  }
})

describe("App", () => {
  it("renders the to-do page", () => {
    expect(mount(App).find("#todo-list-stub").exists()).toBe(true)
  })

  it("loads the jsdom stubs from src/test/setup.ts", () => {
    // jsdom has no matchMedia. Only src/test/setup.ts adds it.
    expect(typeof window.matchMedia).toBe("function")
  })
})
