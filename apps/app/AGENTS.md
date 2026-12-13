# AGENTS.md

Facts and invariants for `apps/app`. Setup and scripts are in [`README.md`](README.md).

## Scope

One page: a to-do list. Vue 3.5, Vite, Tailwind v4, and four shadcn-vue components. No router,
no store, no form library, no dark mode.

## Layers

- `TodoList.vue` → `useTodos()` → `api/todos.ts` → `api/client.ts`.
- Components hold no HTTP calls.
- `api/client.ts` throws at load when `VITE_API_BASE_URL` is empty. Every request stops after
  10 s (`REQUEST_TIMEOUT_MS`).
- `api/todos.ts` maps every failure to one `ApiError`. No call returns a raw `openapi-fetch`
  error.
- `useTodos()` returns plain refs, not `readonly()` wrappers.
- Writes update the local list from the response. They do not reload the list.
- `add()` returns `true` when it creates the to-do. The page clears the draft only then, and
  marks the input `aria-invalid` after a failed add.
- `add()` sends nothing while `load()` runs. A late load result would otherwise drop the new row.
- An Enter that ends an IME composition does not submit the draft.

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
- `nginx.conf` sets the CSP and `Referrer-Policy` of the image. The production edge replaces
  the CSP.

## Testing

- Vitest with jsdom. Tests are in `src/**/__tests__/`.
- `src/test/setup.ts` holds the jsdom stubs that reka-ui needs.
- Each test file mocks the layer below the unit under test. The `TodoList.vue` test mocks
  `useTodos()`. The `useTodos()` test mocks `api/todos.ts`.
