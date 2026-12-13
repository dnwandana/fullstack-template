# @fullstack/app

This app has one page: a to-do list. It uses Vue 3.5, Vite, Tailwind v4, and four shadcn-vue
components. It has no router, no store, and no form library.

## Setup

1. Copy `.env.example` to `.env`. The file holds `VITE_API_BASE_URL=http://localhost:3000`.
2. Start the API. Its `CORS_ALLOWED_ORIGINS` must hold `http://localhost:8080`.
3. Run `pnpm dev` from the repository root.
4. Open `http://localhost:8080`.

`api/client.ts` throws at load when `VITE_API_BASE_URL` is empty.

## Scripts

Run `dev`, `build`, `typecheck`, `test`, `lint`, and `format` from the repository root through
Turborepo, for example `pnpm turbo run test --filter=@fullstack/app`. Turborepo then applies
its cache and the strict env mode. Run `preview` and `api:types` with
`pnpm --filter @fullstack/app <script>`. They are not Turborepo tasks.

| Script      | Command                                                             | What it does                                         |
| ----------- | ------------------------------------------------------------------- | ---------------------------------------------------- |
| `dev`       | `vite`                                                              | Starts the dev server on port 8080.                  |
| `build`     | `vue-tsc -b && vite build`                                          | Type-checks, then builds the bundle into `dist/`.    |
| `preview`   | `vite preview`                                                      | Serves the built bundle.                             |
| `typecheck` | `vue-tsc -b --force`                                                | Type-checks the app and the tests.                   |
| `test`      | `vitest run`                                                        | Runs the unit tests once.                            |
| `lint`      | `run-s lint:*`                                                      | Runs oxlint, then ESLint. Both use `--fix`.          |
| `format`    | `prettier --write --experimental-cli src/`                          | Formats `src/` only.                                 |
| `api:types` | `openapi-typescript ../api/openapi.json -o src/api/schema.d.ts`     | Generates the API types from `apps/api/openapi.json`. |

The `lint` script rewrites files. The `format` script skips the vendored files in
`src/components/ui/`.

## Data flow

`TodoList.vue` → `useTodos()` → `api/todos.ts` → `api/http.ts` and `api/client.ts`

- `client.ts` is an `openapi-fetch` client. Every request stops after 10 s.
- `todos.ts` holds the `Todo` type and the four calls.
- `http.ts` holds `ApiError`, `call`, and `callWithBody`. It maps every failure to one
  `ApiError`. The error has a message and an optional `requestId`.
- The message is the `message` of a JSON error body. The code joins a string array with "; ".
- The message is `"Cannot reach the API (HTTP <status>)"` when the body is not the error shape.
  An nginx 502 page is an example.
- The message is `"Cannot reach the API"` for a network error or a timeout.
- The page shows the error inline with `role="alert"` and the `requestId`.
- The API checks the title. The page shows the API message.
- The "Add" button is disabled while a create runs.
- A row is disabled while its update or delete runs.
- Writes update the local list from the response.

## API types

`src/api/schema.d.ts` is generated from `apps/api/openapi.json`. Never edit it.

1. After an API change, run `pnpm openapi` from the repository root. It builds the API document,
   then the UI types.
2. When only `openapi.json` changed, run `pnpm --filter @fullstack/app api:types`.
3. Run `pnpm openapi:check` to compare both files with fresh output.

## Docker image

`Dockerfile` builds the image. It takes `VITE_API_BASE_URL` as a build argument. Vite bakes the
value into the bundle, so a new value needs a rebuild.

`nginx.conf` serves the SPA. It falls back to `index.html`. It sets long cache headers for
assets. It sets the `Content-Security-Policy` and `Referrer-Policy` headers.

`nginx.conf` includes `/etc/nginx/snippets/*.conf` in its `server` block. The local compose
stack mounts `nginx/local-api.conf` there, so the local `app` service forwards `/api/` and
`/health` to the API. Production never mounts this folder.

The production edge replaces the CSP with a CSP that names the API origin in `connect-src`.
