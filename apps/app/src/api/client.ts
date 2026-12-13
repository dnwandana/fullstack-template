import createClient, { type Client } from "openapi-fetch"
import type { paths } from "./schema"

export const REQUEST_TIMEOUT_MS = 10_000

const baseUrl: string | undefined = import.meta.env.VITE_API_BASE_URL

if (!baseUrl) {
  throw new Error(
    "VITE_API_BASE_URL is empty. Set it in apps/app/.env (see apps/app/.env.example).",
  )
}

export const api: Client<paths> = createClient<paths>({
  baseUrl,
  // The request stops on the signal of the caller (on the Request) or after the timeout.
  fetch: (request) =>
    globalThis.fetch(request, {
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]),
    }),
})
