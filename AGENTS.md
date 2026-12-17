# AGENTS.md

Monorepo root guidance. This file holds facts and invariants only. Procedures live in
[`README.md`](README.md) and [`DEVELOPMENT.md`](DEVELOPMENT.md). Per-app facts live in
`apps/api/AGENTS.md` and `apps/app/AGENTS.md`. `apps/api/README.md` is the canonical reference
for environment variables and routes.

`AGENTS.md` is the only file for agent instructions. Do not add `CLAUDE.md`, `GEMINI.md`,
`.cursorrules`, `.github/copilot-instructions.md`, or a symlink to `AGENTS.md`. Cite code by
symbol and file, never by line number. Write prose in ASD-STE100 Simplified Technical English.

Facts marked **(sync)** repeat in more than one file. Change every named place together.

## Workspace

- **Packages**: `apps/api` (`@fullstack/api`: the NestJS 12 API and the BullMQ worker, Drizzle
  ORM) and `apps/app` (`@fullstack/app`: Vue 3 and Vite). There is no shared package. The
  contract between them is the OpenAPI document.
- **Job flow**: the API writes the row to the database (PostgreSQL or SQLite), then adds a
  job with the row id to BullMQ. The worker takes the job from Redis. The queue is
  optional. With `QUEUE_ENABLED=false`, the API adds no job, the worker idles, and no
  process uses Redis.
- **Two database dialects**: PostgreSQL is the main database. SQLite
  (`DATABASE_URL=file:<path>`) is for small projects and proofs of concept on one host. The
  scheme of `DATABASE_URL` selects the dialect at start. This is the one exception to the
  goal "one way to do each thing", because a small project needs no database server. A
  table that both dialects hold uses SQLite-safe features only: no `jsonb` operators, no
  `pgEnum`, no arrays, and no logic that needs a database-side `now()`.
- **(sync)** The two schemas: `apps/api/src/db/schema.ts` (PostgreSQL) and
  `apps/api/src/db/schema.sqlite.ts` (SQLite) hold the same tables, columns, SQL names, and
  index names. `db:generate` writes both `apps/api/drizzle/` and `apps/api/drizzle-sqlite/`.
  `schema-parity.spec.ts` enforces the columns and the row types.
- **Package manager**: pnpm only, through the root `packageManager` pin. Run `pnpm <script>`.
  The one `npm` use is `npm i -g pnpm@<version>` in the two Dockerfiles. Never `yarn`.
- **(sync)** Node `26.15.0`: `.nvmrc`, `engines.node` in the three `package.json` files (root,
  api, app), and `node:26.15.0-alpine` in `apps/api/Dockerfile` and `apps/app/Dockerfile`.
  `engineStrict: true` makes the gate hard. The rule also covers the Node major of the type
  packages: `@types/node` 26.x in `apps/api` and `apps/app`, and `@tsconfig/node26` in
  `apps/app`. For these packages, the rule syncs the major version, not the range.
- **(sync)** The pnpm version: `packageManager` in the root `package.json` and the
  `npm i -g pnpm@<version>` line in the two Dockerfiles.
- **Supply chain**: `pnpm-workspace.yaml` sets `minimumReleaseAge: 4320`,
  `trustPolicy: no-downgrade`, `blockExoticSubdeps: true`, and `allowBuilds` (every package
  with an install script, each with a reason). Do not lower these settings to install a
  package. An exception (`minimumReleaseAgeExclude`, `trustPolicyExclude`) names an exact
  version, a reason, and a date.
- **`better-sqlite3`** has no `allowBuilds` entry. It has no install script, it sets
  `gypfile: false`, and its tarball holds the prebuilt binaries. Keep it on 13 or newer.
  Version 12 downloads its binary at install time, outside the provenance and the lockfile
  hash.
- **Versions**: the newest version on the npm `latest` tag that is at least 3 days old.
  Exceptions: `drizzle-orm` stays on 0.45. TypeScript stays on 6.0.x until the toolchain
  supports 7.
- **Turborepo runs in strict env mode.** A variable that is not in an `env` array of
  `turbo.json` is `undefined` inside the task, except `NODE_ENV` (`globalEnv`) and `VITE_*`
  (Turborepo infers Vite in both packages). No task lists an API variable: `nest build`
  reads none, and the unit tests use stubs, defaults, and `PLACEHOLDER_ENV`. `build.env`
  lists `VITE_API_BASE_URL`, the one variable that a build reads. The `build` inputs add
  `.env*`, so a changed `.env` file invalidates the cached build.
- **(sync)** An API env var touches six places: `apps/api/src/config/env.ts`,
  `apps/api/.env.example`, `apps/api/.env.test.example`, `/.env.example` when Docker needs it,
  `PLACEHOLDER_ENV` in `apps/api/src/openapi.ts` when the variable is required and has no
  default, and the table in `apps/api/README.md`.
- **Generated files**: `apps/api/openapi.json` and `apps/app/src/api/schema.d.ts` are tracked
  and never edited or reformatted. Prettier, ESLint, and oxlint ignore them. Run `pnpm openapi`
  after an API change. Run `pnpm openapi:check` before you hand over a change. It compares with
  the working tree.

## Commands

- `test` runs unit tests only. They need no service. They cover SQLite and the queue-off
  path (`apps/api/src/sqlite-queue-off.spec.ts`). `test:e2e` runs the API e2e tests on
  PostgreSQL only. It runs outside Turborepo, is never cached, and needs PostgreSQL, Redis,
  and `apps/api/.env.test`.
- To run one test file, call Vitest in the package. The commands skip Turborepo and its cache.
  - API unit: `pnpm --filter @fullstack/api exec vitest run src/todos/todos.service.spec.ts`
  - API e2e:
    `pnpm --filter @fullstack/api exec vitest run --config vitest.e2e.config.ts test/todos.e2e-spec.ts`
  - App: `pnpm --filter @fullstack/app exec vitest run src/api/__tests__/todos.test.ts`
  - Add `-t '<test name>'` to run only the tests with a matching name.
- `qa/` is not `test:e2e`. It holds a browser test plan in plain language. An agent runs it
  with the `agent-browser` CLI against the running app and API. `qa/prompt.md` gives the
  procedure. No script and no CI job runs it. Git ignores `qa/reports/`.
- **(sync)** The cases in `qa/test-cases/` repeat the page text, the accessible names, and the
  error messages of `TodoList.vue`, `apps/app/src/api/http.ts`, and
  `apps/api/src/todos/todos.schemas.ts`. Change the cases together with these files.
- The `lint` script of `apps/app` rewrites files (`oxlint --fix`, then `eslint --fix`). The
  `lint` script of `apps/api` is read-only (`oxlint --type-aware`).
- `format` in `apps/api` runs `prettier --write .` on the whole package. `format` in `apps/app`
  runs Prettier on `src/` only, except the vendored files in
  `apps/app/src/components/ui/`. Root markdown has no Prettier owner. Edit it by hand.

## Docker

- **Production** (`docker-compose.yml`): edge `nginx`, `app`, `api`, `worker`. No datastore
  service. One volume, `app_data`, mounts at `/app/data` on `api` and `worker`. It holds
  the SQLite file (`DATABASE_URL=file:/app/data/app.db`) and stays empty with PostgreSQL.
  With PostgreSQL, `DATABASE_URL` points at a managed service. When the queue is on,
  `REDIS_URL` points at a managed Redis.
- **Local** (`docker-compose.local.yml`): `app`, `api`, `worker`, `postgres`, `redis`, and the
  `app_data` volume. Env comes from `.env.local`, with host `postgres` in `DATABASE_URL` or
  `file:/app/data/app.db`, and host `redis` in `REDIS_URL`. Compose sets `NODE_ENV=development`. Compose reads `POSTGRES_*` from the root `.env`, not from
  `.env.local`. `app` (port 80), `postgres`, and `redis` publish on `127.0.0.1` only.
- The local PostgreSQL user is `app_user` with the password `app_password`. PostgreSQL rejects
  role names that start with `pg_`.
- `api` and `worker` use one image (`fullstack-api`) and one `env_file` in each compose file.
  Their logs rotate at 10 MB x 5 files.
- `postgres_data` mounts at `/var/lib/postgresql`, not `/var/lib/postgresql/data`. PostgreSQL
  18 moved `PGDATA`. The old path loses data on every container recreate, with no error.
- SQLite runs on one host only, on a local filesystem or a named volume. A network
  filesystem, a path on `/mnt/c` in WSL, or a Windows bind mount breaks the file locks.
- Do not run `down -v` on a SQLite server. It deletes `app_data` and the database file.
- Compose has no profiles. `worker` starts in both stacks. With `QUEUE_ENABLED=false`, it
  idles and serves `/health` and `/ready`, so its healthcheck stays green. The local
  `postgres` and `redis` services start in each configuration and run idle when no process
  uses them.
- **(sync)** When the queue is on, Redis needs `appendonly yes` and
  `maxmemory-policy noeviction` (BullMQ): the local compose command and the managed Redis
  settings.
- **(sync)** Paths: the API has no global prefix. `nginx/local-api.conf` strips `/api`.
  `api.conf.template` forwards `/v1/` and `= /health` only. A new public path needs an edge
  rule.
- **(sync)** Health paths and ports: `/health`, `/ready`, `3000`, and `3001` appear in the
  health controller, the Dockerfile healthcheck, the compose `worker` healthcheck, and the
  nginx files.
- The API listens with no host argument in `apps/api/src/main.ts` (IPv4 and IPv6). The
  `localhost` healthchecks depend on this.
- TLS: one wildcard pair in `certs/`: `<DOMAIN>.fullchain.pem` and `<DOMAIN>.privkey.pem`.
  Vhosts render from `nginx/templates/*.template` at container start. Only `${DOMAIN}` is
  substituted, so do not escape nginx variables.
- `default.conf.template` is the catch-all vhost. It answers 444 on port 80 and refuses the TLS
  handshake on 443, so an unknown Host never reaches the API.
- `docker-compose.yml` stops when `DOMAIN` is not set.
- nginx sets `X-Request-Id` to its own `$request_id` in both stacks. A value from the client does
  not reach the API.
- **(sync)** The SPA CSP: `apps/app/nginx.conf` (the image and the local stack) and
  `nginx/templates/app.conf.template` (the production edge). The edge copy hides the CSP of the
  image and adds the API origin to `connect-src`. Change both copies together.
- `VITE_API_BASE_URL` is baked into the app image at build time. A change needs a rebuild.
- Migrations never run automatically. Release order on PostgreSQL: build, migrate, up.
  Release order on SQLite: build, stop `api` and `worker`, migrate, up. A SQLite migration
  holds the write lock, and a waiting write blocks its process for up to 5 s.
