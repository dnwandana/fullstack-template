# AGENTS.md

Facts and invariants for `apps/api`. Commands, routes, and environment variables are in
[`README.md`](README.md).

## Scope

The NestJS 12 API and the BullMQ worker in one package. ESM build through `nest build`. Express
adapter. PostgreSQL through Drizzle ORM 0.45 and `@nestjs/drizzle`. Redis through BullMQ. The
API has no global prefix. URI versioning gives `/v1`. `/health` and `/ready` are version
neutral.

## Layout and imports

- ESM: relative imports end in `.js`. Never `import type` an injected class. Nest needs the
  class at run time to resolve the provider.
- There are no path aliases.
- `tsconfig.build.json` keeps `rootDir: ./src`. Without it, a root file such as
  `drizzle.config.ts` moves the output to `dist/src/`.
- Two entry points: `src/main.ts` (HTTP) and `src/worker.ts` (queue worker). They share
  `config/`, `db/`, `queue/`, `health/`, and `TodosQueueModule`.
- `queue/` holds only the Redis connection profiles (`QueueModule.forProducer()`,
  `QueueModule.forWorker()`) and the default job options (`DEFAULT_JOB_OPTIONS`). The feature
  owns its queue: `todos/todos.queue.ts` holds `TODOS_QUEUE`, `TODO_CREATED_JOB`,
  `TodoCreatedPayload`, `jobIdFor`, and `TodosQueueModule`.
- `TodosQueueModule` stays one `const`. Nest 12 keys a dynamic module by reference, so all
  importers share one `Queue` and one producer connection. A factory function or a second
  `registerQueue` call gives one `Queue` and one Redis connection per importer.
- `HealthModule` imports `TodosQueueModule`, because `RedisHealthIndicator` pings Redis through
  the todos queue connection. This is the one import from a feature into a shared folder.
- `WorkerModule` imports `TodosQueueModule` and `TodoProcessor`. It must not import HTTP-only
  modules (`TodosModule`, the throttler).
- One `nest build --watch` serves both entry points in `dev`. Two watchers delete each other's
  `dist/`.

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

## Data

- Drizzle columns carry explicit SQL names. There is no `casing` option.
- `db:generate` writes SQL to `drizzle/`. The SQL files are tracked. `"files": ["dist",
"drizzle"]` in `package.json` puts them into the image.
- Migrations never run automatically. `dist/migrate.js` applies them.
- The `pg` pool has bounds: `max: 10`, `connectionTimeoutMillis: 5000`,
  `statement_timeout: 10000`. The migration pool sets `statement_timeout: 0`, because an index
  build or a backfill can run longer than 10 s.

## Queue and worker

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
- e2e tests use Redis database `/1`. A guard test fails when `REDIS_URL` does not end in `/1`.
- e2e files run one after another, because they share one database and one queue.
- `openapi.json` is generated and tracked. One e2e test compares `/docs-json` with it.
