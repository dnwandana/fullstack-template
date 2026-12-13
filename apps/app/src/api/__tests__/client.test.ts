// @vitest-environment node
import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest"

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.resetModules()
})

describe("api client", () => {
  it("types VITE_API_BASE_URL as a string", () => {
    expectTypeOf(import.meta.env.VITE_API_BASE_URL).toEqualTypeOf<string>()
  })

  it("throws at load when VITE_API_BASE_URL is empty", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "")
    await expect(import("@/api/client")).rejects.toThrow("VITE_API_BASE_URL")
  })

  it("sends each request to VITE_API_BASE_URL with a 10 s timeout signal", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "http://api.test")
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ items: [] }))
    vi.stubGlobal("fetch", fetchMock)
    const timeout = vi.spyOn(AbortSignal, "timeout")

    const { api, REQUEST_TIMEOUT_MS } = await import("@/api/client")
    await api.GET("/v1/todos")

    expect(REQUEST_TIMEOUT_MS).toBe(10_000)
    expect(timeout).toHaveBeenCalledWith(10_000)
    const request = fetchMock.mock.calls[0]?.[0] as Request
    expect(request.url).toBe("http://api.test/v1/todos")
  })

  it("keeps the signal of the caller beside the timeout", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "http://api.test")
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ items: [] }))
    vi.stubGlobal("fetch", fetchMock)

    const { api } = await import("@/api/client")
    const caller = new AbortController()
    await api.GET("/v1/todos", { signal: caller.signal })

    const init = fetchMock.mock.calls[0]?.[1]
    expect(init?.signal?.aborted).toBe(false)
    caller.abort()
    expect(init?.signal?.aborted).toBe(true)
  })
})
