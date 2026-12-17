# AGENTS.md

Facts and invariants for `apps/api`. Commands, routes, and environment variables are in
[`README.md`](README.md).

## Scope

The NestJS 12 API and the BullMQ worker in one package. ESM build through `nest build`. Express
adapter. PostgreSQL or SQLite through Drizzle ORM 0.45 and `@nestjs/drizzle`. The scheme of
`DATABASE_URL` selects the dialect at start (`dialectOf` in `src/db/dialect.ts`). Redis
through BullMQ, only when `QUEUE_ENABLED` is `true` (the default). The
API has no global prefix. URI versioning gives `/v1`. `/health` and `/ready` are version
neutral.

## Layout and imports

- ESM: relative imports end in `.js`. Never `import type` an injected class. Nest needs the
  class at run time to resolve the provider.
- There are no path aliases.
- `tsconfig.build.json` keeps `rootDir: ./src`. Without it, a root file such as
  `drizzle.config.ts` moves the output to `dist/src/`.
- Two entry points: `src/main.ts` (HTTP) and `src/worker.ts` (queue worker). They share
  `config/`, `db/`, `queue/`, `health/`, and `TodosQueueWhenEnabled`.
- `queue/` holds only the Redis connection profiles (`QueueModule.forProducer()`,
  `QueueModule.forWorker()`) and the default job options (`DEFAULT_JOB_OPTIONS`). The feature
  owns its queue: `todos/todos.queue.ts` holds `TODOS_QUEUE`, `TODO_CREATED_JOB`,
  `TodoCreatedPayload`, `jobIdFor`, and `TodosQueueModule`.
- `TodosQueueModule` stays one `const`. Nest 12 keys a dynamic module by reference, so all
  importers share one `Queue` and one producer connection. A factory function or a second
  `registerQueue` call gives one `Queue` and one Redis connection per importer.
- `TodosQueueWhenEnabled` (`todos/todos.queue-when-enabled.ts`) is one `const`:
  `ConditionalModule.registerWhen(TodosQueueModule, 'QUEUE_ENABLED')`. `TodosModule` and
  `HealthModule` import this one `const`, and `TodosWorkerModule` imports `TodosQueueModule`
  itself, so all importers still share one `Queue`. It has its own file, because
  `registerWhen` starts a 5 s timer when it runs. Unit tests import `todos.queue.ts` for the
  names and must not start that timer.
- `HealthModule` imports `TodosQueueWhenEnabled`, because `RedisHealthIndicator` pings
  Redis through the todos queue connection. This is the one import from a feature into a
  shared folder.
- `WorkerModule` imports `TodosWorkerModule` (`worker/todos-worker.module.ts`:
  `TodosQueueModule` and `TodoProcessor`) only when the queue is on. It must not import
  HTTP-only modules (`TodosModule`, the throttler).
- One `nest build --watch` serves both entry points in `dev`. Two watchers delete each other's
  `dist/`.
- `dev` builds `dist/` one time before it starts the watcher and the two `node --watch`
  runners. The watcher uses `nest-cli.watch.json`, which sets `deleteOutDir: false`. A
  runner that loses its file to a deleted `dist/` does not restart when the file comes back.
- **(sync)** `nest-cli.watch.json` is a copy of `nest-cli.json` with `deleteOutDir: false`.
  Change the two files together.

## Request pipeline

- The global pipe, filter, and guard are `APP_*` providers in `AppModule`, so the e2e app gets
  the same pipeline. `configureApp` in `configure-app.ts` holds the rest: pino-http, the body
  parser, helmet, CORS, `trust proxy`, versioning, and shutdown hooks.
- `openapi.ts` reuses `applyVersioning` and `buildOpenApiConfig` from `configure-app.ts`.
- **(sync)** The CORS methods in `configureApp` name every route verb (`GET`, `POST`, `PATCH`,
  `DELETE`). A new verb fails at preflight until you add it there.
- The API trusts exactly one proxy hop (`trust proxy` 1). A CDN in front of the edge changes
  this value.
- Controller → service → repository. Controllers do HTTP only.
- Zod schemas cover every body, param, and response. They are the source of the OpenAPI
  document. Bodies use `z.strictObject`.
- The error body is always `{ statusCode, error, message, requestId }`. The filter
  (`HttpExceptionFilter`) builds every error body. It logs a 5xx by its codes
  (`errorCodes()` in `common/error-codes.ts`), never by its message, because the message can
  hold user text.
- `hideBodyParserDetails` in `configure-app.ts` owns the body-parser errors. It turns them into
  HttpExceptions with fixed messages ("Malformed JSON body", "Payload too large"). It writes
  one `warn` line with `errorType`, `method`, and `path`. The line holds no body, no error
  message, and no query string.
- pino-http owns the request id (`genReqId`). It runs before the body parser, so a 413 and a
  malformed-JSON 400 also carry `X-Request-Id`.
- `main.ts` and `createTestApp` create the app with `bodyParser: false`. `configureApp` mounts
  the JSON parser only, so the API never reads a form body.
- `migrate.ts`, `worker.ts`, and `openapi.ts` run their script part only when
  `isEntryModule(import.meta.url)` is true. It resolves symlinks, so a symlinked path also
  starts the file. An import never runs the script part.
- The throttler is in memory, per process, per IP, and per route.

## Health

- `HealthController` keeps `HealthCheckService` from `@nestjs/terminus`. Do not call the
  indicators directly. The service logs "Health Check has failed!", the only log line for a
  failed `/ready`. It also answers 503 after `beforeApplicationShutdown`.
- With the queue off, `/ready` reports `redis: "disabled"` and answers 200 when `db` is
  `up`. `HealthController.ready` writes `disabled` itself when
  `RedisHealthIndicator.enabled` is `false`. It does not call `HealthCheckService` for
  Redis. Terminus 12.2 keeps only `up`, `degraded`, and `down`, so a `disabled` result from
  an indicator is lost and the answer becomes 503. The `db` check still goes through
  `HealthCheckService`, so the 503 after shutdown stays.
- On SQLite, `DbHealthIndicator` reads `sqlite_master`. `select 1` reads no page of the
  file. The 1 s timeout cannot stop a sync call.

## Data

- Drizzle columns carry explicit SQL names. There is no `casing` option.
- `db:generate` writes SQL to `drizzle/` (PostgreSQL) and `drizzle-sqlite/` (SQLite). The
  SQL files are tracked. The runtime `COPY` lines of `apps/api/Dockerfile` put both folders
  into the image. The `"files"` field of `package.json` does not.
- `isSqliteDatabase(db)` in `db/db.module.ts` gives the dialect of an injected database.
  The repository provider, `DbHealthIndicator`, and `resetState` use it.
- `sqlitePath` in `db/dialect.ts` is the only reader of a `file:` path. No code calls
  `new URL()` on a `file:` value. A relative path resolves against `apps/api` (`/app` in
  the image).
- `openSqlite` in `db/sqlite.ts` sets these PRAGMAs, in this order: `journal_mode = WAL`,
  `synchronous = NORMAL`, `foreign_keys = ON`, `secure_delete = ON`. The busy timeout is
  5000 ms.
- The API and the worker open SQLite with `fileMustExist: true`. Only the migration CLI and
  the tests create the file (parent folder mode `0o700`). A wrong path stops the start with
  the path and the next action.
- `better-sqlite3` is sync. A slow query or a lock wait (up to 5 s) blocks the whole
  process.
- `SqliteTodosRepository.list` orders by `created_at DESC, rowid DESC`, because millisecond
  timestamps can tie. The SQLite index `todos_created_at_idx` is ascending. SQLite reads it
  backwards. SQLite `update` sets `updatedAt` with `new Date()`. `update` and `remove`
  lowercase the id.
- Never set the `verbose` option of `better-sqlite3` or the Drizzle `logger`. Both write
  the query parameters, which hold user text.
- On SQLite, `runMigrations` sets `foreign_keys = OFF`, applies `drizzle-sqlite/`, and runs
  `foreign_key_check`. A row in that result fails the CLI.
- Migrations never run automatically. `dist/migrate.js` applies them.
- The `pg` pool has bounds: `max: 10`, `connectionTimeoutMillis: 5000`,
  `statement_timeout: 10000`. The migration pool sets `statement_timeout: 0`, because an index
  build or a backfill can run longer than 10 s.

## Queue and worker

- `QUEUE_ENABLED` (`true` or `false`, default `true`) turns the queue on or off.
  `ConditionalModule.registerWhen(…, 'QUEUE_ENABLED')` removes the queue modules when the
  value is `false`. `REDIS_URL` is required only when the queue is on.
- With the queue off, `TodosService.enqueueCreated` returns at once, and `create` still
  answers 201. The API writes one start line: "Queue off (QUEUE_ENABLED=false): the API
  adds no jobs and does not use Redis."
- The worker idles when the queue is off. It has no BullMQ connection and no processor. It
  serves `/health` and `/ready` on `WORKER_PORT` and writes one start line: "Queue off
  (QUEUE_ENABLED=false): the worker takes no jobs."
- Jobs carry ids, not rows. A custom `jobId` has no `:` and is not an integer. BullMQ refuses
  both.
- Each processor is idempotent and treats a missing row as done.
- The producer connection fails fast (`enableOfflineQueue: false`, `maxRetriesPerRequest: 1`).
  The worker connection blocks.
- `TodosService.enqueueCreated` races `queue.add()` against 2 s (`ENQUEUE_TIMEOUT_MS`). Keep the
  race. `commandTimeout` does not bound a connection that was never ready: ioredis starts its
  timer only in `sendCommand`, and `queue.add()` waits for the `ready` event first.
- The processor logs an error by its codes only (`errorName` and `errorCodes()`), never by its
  message. A Drizzle error message holds the query parameters. BullMQ keeps the message as
  `failedReason` in Redis, so do not put user data in an error message.

## Testing

- Unit tests are `*.spec.ts` files beside the code. e2e tests are `test/*.e2e-spec.ts`.
- e2e tests use `.env.test` only (`ignoreEnvFile: true` when `NODE_ENV=test`).
- e2e tests need the queue on and use Redis database `/1`. The global setup refuses
  `QUEUE_ENABLED=false` and a `REDIS_URL` that does not end in `/1`.
- `pnpm test` covers SQLite and the queue-off path with no service.
  `src/sqlite-queue-off.spec.ts` migrates a SQLite file in a temp folder, starts
  `AppModule` with `QUEUE_ENABLED=false`, and calls the four routes and `/ready`.
- The e2e suite runs on PostgreSQL only. `schema-parity.spec.ts` keeps the SQLite schema
  equal to the PostgreSQL schema.
- e2e files run one after another, because they share one database and one queue.
- `openapi.json` is generated and tracked. One e2e test compares `/docs-json` with it.
