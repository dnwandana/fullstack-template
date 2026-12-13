# AGENTS.md

Facts and invariants for `apps/app`. Setup and scripts are in [`README.md`](README.md).

## Scope

One page: a to-do list. Vue 3.5, Vite, Tailwind v4, and four shadcn-vue components. No router,
no store, no form library, no dark mode.

## Layers

- `TodoList.vue` → `useTodos()` → `api/todos.ts` → `api/http.ts` and `api/client.ts`.
- Components hold no HTTP calls.
- `api/client.ts` throws at load when `VITE_API_BASE_URL` is empty. Every request stops after
  10 s (`REQUEST_TIMEOUT_MS`).
- `api/http.ts` maps every failure to one `ApiError`. No call returns a raw `openapi-fetch`
  error. `api/http.ts` does not import `api/client.ts`, so `ApiError` loads with no
  `VITE_API_BASE_URL`.
- `api/todos.ts` holds the `Todo` type and the four calls. It does not re-export `ApiError`.
- `useTodos()` returns plain refs, not `readonly()` wrappers.
- Writes update the local list from the response. They do not reload the list.
- `add()` returns an `AddResult`: `"created"`, `"skipped"`, or `"failed"`. The page clears the
  draft only on `"created"`. It marks the input `aria-invalid` only on `"failed"`.
- `add()` owns the guard. It sends nothing and returns `"skipped"` for an empty title, while a
  create runs, and while `load()` runs. A late load result would otherwise drop the new row.
  The page calls `add()` with the raw draft.
- An Enter that ends an IME composition does not submit the draft.
- The API checks the title. The page shows the API message. The app has no copy of the title
  rule.

## Generated types

- `src/api/schema.d.ts` is generated from `apps/api/openapi.json` by `api:types`.
- Never edit or format it. Prettier, ESLint, and oxlint ignore it.

## Components and theme

- `src/components/ui/` holds vendored shadcn-vue components (`button`, `input`, `checkbox`,
  `card`) with local edits. A re-add with the shadcn-vue CLI overwrites them.
- Prettier skips `src/components/ui/` (`.prettierignore`), so the vendored files keep their
  upstream format.
- The `@` alias points at `src/`. The vendored components import `@/lib/utils`.
- The theme tokens are in `src/assets/tailwind.css`. `components.json` names this file.

## Build

- **(sync)** The dev port 8080 (`server.port` in `vite.config.ts`) and `CORS_ALLOWED_ORIGINS`
  in `apps/api/.env.example`.
- `vue-tsc -b` is the only type gate. `vite build` alone never type-checks. Keep the
  `vue-tsc -b && vite build` chain.
- `VITE_API_BASE_URL` is baked into the bundle at build time.
- **(sync)** `nginx.conf` sets the CSP and `Referrer-Policy` of the image.
  `nginx/templates/app.conf.template` hides this CSP at the production edge and sends its own
  CSP with the API origin in `connect-src`. Change both CSP copies together.
- `nginx.conf` has `include /etc/nginx/snippets/*.conf;` in its `server` block. nginx accepts a
  glob with no match, so the image runs with no snippet. The local compose stack mounts
  `nginx/local-api.conf` there for the `/api/` proxy.
- Production never mounts `/etc/nginx/snippets`. The edge forwards every path of the app host
  to this image, so a snippet in that folder is public.

## Testing

- Vitest with jsdom. Tests are in `src/**/__tests__/`.
- `src/test/setup.ts` holds the jsdom stubs that reka-ui needs.
- Each test file mocks the layer below the unit under test. The `TodoList.vue` test mocks
  `useTodos()`. The `useTodos()` test mocks `api/todos.ts`.
