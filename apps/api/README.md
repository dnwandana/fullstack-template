# @fullstack/api

This package holds the HTTP API and the queue worker. One image runs both. The API runs `node dist/main.js`. The worker runs `node dist/worker.js`.

## Setup

1. Copy `.env.example` to `.env`.
2. Set `DATABASE_URL`. Use a PostgreSQL URL, or `file:./data/dev.db` for SQLite.
3. Set `REDIS_URL`. To run with no Redis, set `QUEUE_ENABLED=false` in place of this step.
4. Run `pnpm build`.
5. Run `pnpm db:migrate`. On SQLite, this step creates the database file.
6. Run `pnpm dev`.

`pnpm dev` builds `dist/` one time. Then it runs one `nest build --watch` and two `node --watch`
runners. The API listens on port 3000. The worker listens on port 3001.

## Configuration

The schema in `apps/api/src/config/env.ts` validates the variables. The process stops at start when a required variable is missing or wrong.

| Variable               | Used by              | Required                            | Default       | Notes                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------- | -------------------- | ----------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `NODE_ENV`             | api, worker          | no                                  | `development` | Use `production` in the production compose, `development` in the local compose, and `test` in e2e.                                                                                                                                                                                                                                                                                                           |
| `PORT`                 | api                  | no                                  | `3000`        |                                                                                                                                                                                                                                                                                                                                                                                                              |
| `WORKER_PORT`          | worker               | no                                  | `3001`        | The worker serves only `/health` and `/ready` on this port. The compose healthcheck repeats the value.                                                                                                                                                                                                                                                                                                       |
| `DATABASE_URL`         | api, worker, migrate | yes                                 | none          | `postgres://…`, `postgresql://…`, or `file:<path>` (SQLite). A relative path resolves against `apps/api` (`/app` in the image). The path is not empty and not `:memory:`, has no `?` and no `#`, does not end in `/`, and does not start with `//` and a host. Only `db:migrate` creates the SQLite file. For a managed PostgreSQL, add `sslmode=verify-full`. One user runs the migrations and the runtime. |
| `QUEUE_ENABLED`        | api, worker          | no                                  | `true`        | `true` or `false`. `false` turns off BullMQ and Redis: the API adds no jobs, and the worker idles.                                                                                                                                                                                                                                                                                                           |
| `REDIS_URL`            | api, worker          | yes, when `QUEUE_ENABLED` is `true` | none          | For a managed Redis, use `rediss://`. A value that is set is always checked. An empty value is the same as no value. The e2e tests need Redis database `/1`, so they never touch your queue.                                                                                                                                                                                                                 |
| `LOG_LEVEL`            | api, worker          | no                                  | `info`        | One of `fatal`, `error`, `warn`, `info`, `debug`.                                                                                                                                                                                                                                                                                                                                                            |
| `CORS_ALLOWED_ORIGINS` | api                  | yes                                 | none          | Comma-separated origins. Use `http://localhost:8080` for `pnpm dev` and `https://app.<DOMAIN>` in production.                                                                                                                                                                                                                                                                                                |
| `RATE_LIMIT_MAX`       | api                  | no                                  | `100`         | Requests per minute, per client IP, per route. The throttler key includes the handler.                                                                                                                                                                                                                                                                                                                       |
| `SWAGGER_ENABLED`      | api                  | no                                  | `false`       | Set `true` to serve `/docs` and `/docs-json`.                                                                                                                                                                                                                                                                                                                                                                |

A new API variable touches these places:

- `apps/api/src/config/env.ts`
- `apps/api/.env.example`
- `apps/api/.env.test.example`
- `/.env.example`, when Docker needs the variable
- `PLACEHOLDER_ENV` in `apps/api/src/openapi.ts`, when the variable is required and has no default
- the table in this file

Do not add an API variable to `turbo.json`. `nest build` reads none.

## Routes

The API has no global prefix. URI versioning gives `/v1`. The health routes have no version.

| Method | Path            | Body                                  | Success                                                                               | Errors                  |
| ------ | --------------- | ------------------------------------- | ------------------------------------------------------------------------------------- | ----------------------- |
| GET    | `/v1/todos`     | none                                  | 200 `{ items: Todo[] }`, newest first, at most 100                                    | 429, 500                |
| POST   | `/v1/todos`     | `{ title }`                           | 201 `Todo`                                                                            | 400, 413, 429, 500      |
| PATCH  | `/v1/todos/:id` | `{ title?, done? }`, at least one key | 200 `Todo`                                                                            | 400, 404, 413, 429, 500 |
| DELETE | `/v1/todos/:id` | none                                  | 204, no body                                                                          | 400, 404, 429, 500      |
| GET    | `/health`       | none                                  | 200 `{ status: "ok" }`. This is liveness. It touches no dependency.                   | none                    |
| GET    | `/ready`        | none                                  | 200 when the database answers within 1 s, and Redis answers within 1 s or is disabled | 503                     |
| GET    | `/docs`         | none                                  | Swagger UI. The route exists only when `SWAGGER_ENABLED=true`.                        | none                    |

- `Todo` is `{ id, title, done, createdAt, updatedAt }`. The `id` is a UUID. The dates are ISO 8601 strings.
- `title` is trimmed. It has 1 to 255 characters. It has no character from U+0000 to U+001F or U+007F.
- A body with an unknown key gives 400.
- `PATCH` with `{}` gives 400 with the message `"Nothing to update"`.
- The `:id` parameter must be a UUID. Otherwise the answer is 400.
- Every 4xx and 5xx answer, except the `/ready` 503, has the body `{ statusCode, error, message, requestId }`. A 500 never shows the cause.
- The `/ready` body is `{ status, details: { db: { status }, redis: { status } }, requestId }`. Each `status` inside `details` is `"up"` or `"down"`. `details.redis.status` is `"disabled"` when `QUEUE_ENABLED=false`. The body has no error text.
- Every response carries the header `X-Request-Id`. A valid incoming value is kept. Otherwise the API makes a new UUID.
- Behind nginx (the production edge and the local stack), nginx sets `X-Request-Id` to its own `$request_id`. A value from the client does not reach the API.
- The API reads JSON bodies only. It does not parse a body of another type, so the validation answers 400.
- The body limit is 100 KB. A larger body gives 413.

## Worker

`dist/worker.js` listens on `WORKER_PORT` for `/health` and `/ready` only.

- The queue is `todos`. The job is `todo.created`. The payload is `{ todoId }`.
- The `jobId` is `todo.created-<id>`.
- A job gets 3 attempts with exponential backoff.
- The API adds the job after the insert. The `add()` call races against 2 s.
- If the enqueue fails, the API logs the error and still answers 201. The job can be lost.
- Use a transactional outbox when a job must never be lost.
- With `QUEUE_ENABLED=false`, the API adds no job, and `POST /v1/todos` still answers 201. The worker takes no jobs. It serves `/health` and `/ready` (`redis: "disabled"`) and writes one start line.

## Migrations

1. Edit `src/db/schema.ts`.
2. Make the same change in `src/db/schema.sqlite.ts`.
3. Run `pnpm db:generate`. Keep the new SQL in `drizzle/` (PostgreSQL) and in `drizzle-sqlite/` (SQLite).
4. Run `pnpm build`.
5. Run `pnpm db:migrate`.

In the image, run `node dist/migrate.js`. Migrations never run automatically. The runtime `COPY` lines of the `Dockerfile` put `drizzle/` and `drizzle-sqlite/` into the image.

`dist/migrate.js` selects the folder from the scheme of `DATABASE_URL`. On SQLite, it creates the file and its folder (mode `0o700`). The API and the worker never create the file. A missing file stops their start with the path and the next action.

Release order on PostgreSQL: build, migrate, up. Release order on SQLite: build, stop `api` and `worker`, migrate, up. A SQLite migration holds the write lock for its whole transaction.

## OpenAPI

`pnpm openapi` writes `openapi.json`. It needs no database and no `.env`. The repository keeps the file.

With `SWAGGER_ENABLED=true`, the API serves `/docs` and `/docs-json`. The production edge never forwards them. Run `pnpm openapi` from the repository root to also regenerate the types of the UI.

## Tests

- `pnpm test` runs the unit tests (`*.spec.ts`). They need no service.
- The unit tests cover SQLite and the queue-off path. `src/sqlite-queue-off.spec.ts` migrates a SQLite file in a temp folder, starts `AppModule` with `QUEUE_ENABLED=false`, and calls the four routes and `/ready`.
- `src/db/schema-parity.spec.ts` fails when the two schemas differ in a column or a row type.
- `pnpm test:e2e` runs the e2e tests (`test/*.e2e-spec.ts`) on PostgreSQL only. They need PostgreSQL, Redis, and `.env.test`.
- Copy `.env.test.example` to `.env.test` and set your credentials.
- The e2e tests need the queue on. The setup refuses `QUEUE_ENABLED=false`.
- `REDIS_URL` must end in `/1`. The setup refuses another database.
- The database name must end in `_test`.
- The global setup drops and recreates the `public` schema of the test database once. It then runs the migrations.

## Scripts

Run each script from `apps/api` with `pnpm <name>`.

| Script         | Command                                                                          | What it does                                                          |
| -------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `build`        | `nest build`                                                                     | Compiles the sources to `dist/`.                                      |
| `dev`          | `nest build && run-p dev:build dev:main dev:worker`                              | Builds `dist/`, then runs the build watcher, the API, and the worker. |
| `dev:build`    | `nest build --watch --config nest-cli.watch.json`                                | Rebuilds `dist/` when a source changes. Keeps `dist/`.                |
| `dev:main`     | `node --watch --env-file-if-exists=.env dist/main.js`                            | Restarts the API when `dist/` changes.                                |
| `dev:worker`   | `node --watch --env-file-if-exists=.env dist/worker.js`                          | Restarts the worker when `dist/` changes.                             |
| `start:prod`   | `node dist/main.js`                                                              | Starts the API.                                                       |
| `start:worker` | `node dist/worker.js`                                                            | Starts the worker.                                                    |
| `lint`         | `oxlint --type-aware src/ test/`                                                 | Checks the code.                                                      |
| `typecheck`    | `tsc --noEmit`                                                                   | Checks the types.                                                     |
| `test`         | `vitest run`                                                                     | Runs the unit tests.                                                  |
| `test:watch`   | `vitest`                                                                         | Runs the unit tests again at each change.                             |
| `test:cov`     | `vitest run --coverage`                                                          | Runs the unit tests with a coverage report.                           |
| `test:e2e`     | `vitest run --config vitest.e2e.config.ts`                                       | Runs the e2e tests.                                                   |
| `format`       | `prettier --write .`                                                             | Formats the files.                                                    |
| `db:generate`  | `drizzle-kit generate && drizzle-kit generate --config drizzle.sqlite.config.ts` | Writes SQL migrations to `drizzle/` and `drizzle-sqlite/`.            |
| `db:migrate`   | `node --env-file-if-exists=.env dist/migrate.js`                                 | Applies the migrations.                                               |
| `openapi`      | `nest build && node dist/openapi.js`                                             | Writes `openapi.json`.                                                |

## Docker image

The `Dockerfile` builds on `node:26.15.0-alpine`. It installs pnpm with npm. It installs the dependencies with `--frozen-lockfile`. It runs `pnpm deploy --prod`. The runtime stage runs as the user `node`. The worker service runs the same image with `node dist/worker.js`.
