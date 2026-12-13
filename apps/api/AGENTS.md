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
  `config/`, `db/`, `queue/`, and `health/`.
- `WorkerModule` must not import HTTP-only modules (`TodosModule`, the throttler).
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
- The error body is always `{ statusCode, error, message, requestId }`. One filter
  (`HttpExceptionFilter`) builds it. The filter never logs the message of a database or
  body-parser error, because the message can hold user text.
- pino-http owns the request id (`genReqId`). It runs before the body parser, so a 413 and a
  malformed-JSON 400 also carry `X-Request-Id`.
- `main.ts` and `createTestApp` create the app with `bodyParser: false`. `configureApp` mounts
  the JSON parser only, so the API never reads a form body.
- `migrate.ts`, `worker.ts`, and `openapi.ts` run their script part only when
  `isEntryModule(import.meta.url)` is true. It resolves symlinks, so a symlinked path also
  starts the file. An import never runs the script part.
- The throttler is in memory, per process, per IP, and per route.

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

## Testing

- Unit tests are `*.spec.ts` files beside the code. e2e tests are `test/*.e2e-spec.ts`.
- e2e tests use `.env.test` only (`ignoreEnvFile: true` when `NODE_ENV=test`).
- e2e tests use Redis database `/1`. A guard test fails when `REDIS_URL` does not end in `/1`.
- e2e files run one after another, because they share one database and one queue.
- `openapi.json` is generated and tracked. One e2e test compares `/docs-json` with it.
