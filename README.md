# Fullstack Template

This is a minimal starter. It has one Vue page, one NestJS API with four to-do routes, and one
BullMQ worker. A new project replaces the to-do feature with its first real feature.

## Documentation map

| File                                       | Content                                                  |
| ------------------------------------------ | -------------------------------------------------------- |
| [`AGENTS.md`](AGENTS.md)                   | Facts and invariants of the monorepo                     |
| [`DEVELOPMENT.md`](DEVELOPMENT.md)         | Daily work, add or remove a feature, QA, agent skills    |
| [`apps/api/README.md`](apps/api/README.md) | Environment variables, routes, worker, migrations        |
| [`apps/api/AGENTS.md`](apps/api/AGENTS.md) | Facts and invariants of the API                          |
| [`apps/app/README.md`](apps/app/README.md) | Setup and scripts of the app                             |
| [`apps/app/AGENTS.md`](apps/app/AGENTS.md) | Facts and invariants of the app                          |

## Prerequisites

- Node `26.15.0`. The file `.nvmrc` holds this version. `engineStrict` makes it a hard gate.
- pnpm 12. Run `npm i -g pnpm@12`, or use the standalone installer. pnpm then switches itself to
  the exact `packageManager` version.
- Docker Engine with Compose v2.
- A database for `pnpm dev`: PostgreSQL 18, or a SQLite file (`DATABASE_URL=file:<path>`).
  SQLite needs no server.
- Redis 8 for `pnpm dev`, only when the queue is on (`QUEUE_ENABLED=true`, the default).
- `pnpm test:e2e` needs PostgreSQL 18 and Redis 8 in each configuration. `pnpm test` needs
  no service. Use local installs, or use the `postgres` and `redis` services of the local
  compose file.
- For `pnpm test:e2e` with the local compose `postgres`, create the test database one time:
  `docker compose -f docker-compose.local.yml exec postgres createdb -U app_user fullstack_template_test`.
  Then set these values in `apps/api/.env.test`:
  `DATABASE_URL=postgresql://app_user:app_password@localhost:5432/fullstack_template_test` and
  `REDIS_URL=redis://localhost:6379/1`.

## Setup

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
cp apps/app/.env.example apps/app/.env
```

For a quick start with no server, set these two values in `apps/api/.env` before you run
`db:migrate`:

```dotenv
DATABASE_URL=file:./data/dev.db
QUEUE_ENABLED=false
```

The path resolves against `apps/api`, so the file is `apps/api/data/dev.db`.
`db:migrate` creates the file and its folder. The API and the worker do not create it.
Keep the file on the Linux filesystem. A path on `/mnt/c` in WSL breaks the file locks.
With PostgreSQL, keep the values of `.env.example`. The database in `DATABASE_URL` must exist.

Then build, migrate, and start:

```bash
pnpm --filter @fullstack/api build && pnpm --filter @fullstack/api db:migrate
pnpm dev
```

The UI runs on `http://localhost:8080`. The API runs on `http://localhost:3000`.

## Scripts

| Script               | What it does                                                                                                    |
| -------------------- | --------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`           | Starts the API, the worker, and the app in watch mode                                                           |
| `pnpm build`         | Builds the API and the app                                                                                      |
| `pnpm lint`          | Lints the API and the app. The app lint rewrites files (`--fix`)                                                |
| `pnpm typecheck`     | Type-checks the API and the app                                                                                 |
| `pnpm test`          | Runs the unit tests only. They need no service and cover SQLite and the queue-off path                          |
| `pnpm format`        | Formats the API and the `src/` folder of the app                                                                |
| `pnpm openapi`       | Writes `apps/api/openapi.json` and `apps/app/src/api/schema.d.ts`                                               |
| `pnpm openapi:check` | Fails when a generated OpenAPI file differs from the API                                                        |
| `pnpm test:e2e`      | Runs the API e2e tests on PostgreSQL. Needs PostgreSQL, Redis, and `apps/api/.env.test`. Runs outside Turborepo |

To run a task for one package, add a Turborepo filter. For example, run
`pnpm turbo run lint --filter=@fullstack/api`. The filter keeps the Turborepo cache and the
strict env mode.

## Services

| Service    | Image                | Command                   | Port    | Local compose         | Production compose                 |
| ---------- | -------------------- | ------------------------- | ------- | --------------------- | ---------------------------------- |
| `nginx`    | `nginx:1.30-alpine`  | Image default             | 80, 443 | No                    | Yes                                |
| `app`      | `nginx:1.30-alpine`  | Image default             | 80      | Yes (published on 80) | Yes                                |
| `api`      | `fullstack-api`      | `node dist/main.js`       | 3000    | Yes                   | Yes                                |
| `worker`   | `fullstack-api`      | `node dist/worker.js`     | 3001    | Yes                   | Yes                                |
| `postgres` | `postgres:18-alpine` | Image default             | 5432    | Yes (127.0.0.1 only)  | No (managed)                       |
| `redis`    | `redis:8.8-alpine`   | `redis-server` with flags | 6379    | Yes (127.0.0.1 only)  | No (managed, when the queue is on) |

The `nginx` service is the edge. It terminates TLS and routes `app.<DOMAIN>` and `api.<DOMAIN>`.
The local compose file has no `nginx` service. In it, the `app` service serves the page and
forwards `/api/` to the `api` service.

`api` and `worker` mount the `app_data` volume at `/app/data` in both compose files. The
volume holds the SQLite file. With PostgreSQL, it stays empty. With `QUEUE_ENABLED=false`,
the `worker` service still starts. It takes no jobs and serves `/health` and `/ready`
only. With SQLite or with the queue off, the local `postgres` and `redis` services still
start and run idle.

## Change the project

[`DEVELOPMENT.md`](DEVELOPMENT.md) tells you how to add, rename, and remove a feature.

## Local Docker

1. Copy `.env.example` to `.env.local`.
2. Set `DATABASE_URL`. For PostgreSQL, use the host `postgres`. For SQLite, use
   `file:/app/data/app.db`.
3. Set `REDIS_URL` with the host `redis`. To run with no queue, set `QUEUE_ENABLED=false`
   in place of `REDIS_URL`.
4. Set `CORS_ALLOWED_ORIGINS=http://localhost`.
5. With PostgreSQL, make the `POSTGRES_*` values in the root `.env` equal to the user, the
   password, and the database in `DATABASE_URL`. Compose reads `POSTGRES_*` from the root
   `.env`, not from `.env.local`. Without a root `.env`, the defaults are `app_user`,
   `app_password`, and `fullstack_template`.
6. Build the images.

   ```bash
   docker compose -f docker-compose.local.yml build
   ```

7. Run the migration. With SQLite, the migration creates the database file in the `app_data`
   volume.

   ```bash
   docker compose -f docker-compose.local.yml run --rm api node dist/migrate.js
   ```

8. Start the stack.

   ```bash
   docker compose -f docker-compose.local.yml up -d
   ```

The app runs on `http://localhost` (bound to `127.0.0.1`). PostgreSQL and Redis publish on `127.0.0.1` only, for the e2e
tests.

The local `app` service runs the app image. Compose mounts `nginx/local-api.conf` at
`/etc/nginx/snippets/api.conf`. The service serves the page and forwards `/api/` and `/health` to
the `api` service.

Rebuild the `app` image once if you built it before `nginx/local-api.conf` existed. An old image
has no `include` line. It answers `/api/v1/todos` with the page HTML, and the page shows
"Cannot reach the API".

```bash
docker compose -f docker-compose.local.yml up -d --build app
```

Run `down -v` only to reset. It deletes `postgres_data`, `redis_data`, and `app_data`.
`app_data` holds the SQLite file.

## Deployment

1. Put one certificate pair in `certs/`. The names are `<DOMAIN>.fullchain.pem` and
   `<DOMAIN>.privkey.pem`.
2. Copy `.env.example` to `.env`. Set the values for your domain and your managed services.
3. For SQLite on one host, set `DATABASE_URL=file:/app/data/app.db`. Keep the Docker data
   on a local disk, not on a network filesystem.
4. When the queue is on, set `appendonly yes` and `maxmemory-policy noeviction` on the
   managed Redis. BullMQ needs both. With `QUEUE_ENABLED=false`, the stack needs no Redis.
5. Release in this order. With PostgreSQL:

```bash
pnpm audit --prod --audit-level high
docker compose build
docker compose run --rm api node dist/migrate.js
docker compose up -d
```

With SQLite, stop `api` and `worker` before the migration. A migration holds the write lock
for its whole transaction. A waiting write blocks its process for up to 5 s.

```bash
pnpm audit --prod --audit-level high
docker compose build
docker compose stop api worker
docker compose run --rm api node dist/migrate.js
docker compose up -d
```

Do not run `docker compose down -v` on a SQLite server. It deletes `app_data` and the
database.

Migrations never run automatically. The edge forwards `/v1/` and `= /health` only.

For maintenance, run `pnpm outdated` and `pnpm audit` on a schedule.

## Known limits

- **Job loss window.** A crash, a Redis error, or the 2 s timeout after the insert loses the
  `todo.created` job. The API still answers 201. The fix for a job that must never be lost is a
  transactional outbox.
- **Rate limit per process and per route.** The throttler counts in memory, per process, per client
  IP, and per route. A second API instance needs shared storage.
- **List cap of 100.** `GET /v1/todos` returns the newest 100 items. There is no paging.
- **Public API with no auth.** Every visitor can read and change every to-do.
- **Edge `/health` is liveness only.** An uptime probe on `https://api.<DOMAIN>/health` does not
  see PostgreSQL or Redis. The `/ready` route stays internal.
- **Missing migration.** The routes answer 500 while `/ready` answers 200.
- **Base images pinned by tag.** A tag can move to a new image. Pin by digest for repeatable
  builds.
- **One database user.** One user runs the migrations and the runtime. To use a DML-only role, do
  these steps:
  1. Create a login role.
  2. Grant `USAGE` on schema `public`.
  3. Grant `SELECT, INSERT, UPDATE, DELETE` on all tables.
  4. Set the same default privileges for tables that the migration user creates.
  5. Put the role in `DATABASE_URL` of `.env`.
  6. Run the migration with the owner URL:
     `docker compose run --rm -e DATABASE_URL=<owner url> api node dist/migrate.js`.
- **TLS to managed datastores is advice only.** `.env.example` advises `sslmode=verify-full` and
  `rediss://`. The API does not enforce them.
- **Provenance limit.** `trustPolicy: no-downgrade` protects only a package that published
  provenance before. These runtime packages have no provenance: `@nestjs/drizzle`,
  `@nestjs/terminus`, `@nestjs/bullmq`, `pg`, `pino-http`, and `helmet`. For them, the 3-day
  `minimumReleaseAge` is the only guard. `@nestjs/drizzle` is at version 0.0.2.
- **Connection pools.** The api and the worker each open a `pg` pool of up to 10 connections. A
  small managed plan allows about 20. A third process needs a bigger plan or a pooler.
- **SQLite: one host and one writer.** SQLite allows one writer at a time, on one host
  only. `better-sqlite3` is sync. A query or a lock wait (up to 5 s) blocks the process for
  its full length, `/health` included. To grow, move to PostgreSQL.
- **SQLite backups.** Stop `api` and `worker`, then copy the `app_data` volume. Or use
  `VACUUM INTO` on the live file. A plain copy of a live file can miss rows that are still
  in the `-wal` file. A backup keeps the deleted titles until the owner removes the backup.
- **SQLite `synchronous = NORMAL`.** After a host crash or a power loss, the last
  transactions can roll back. A crash of the process does not roll them back.
- **SQLite disk use.** The SQLite file shares the host disk and has no size limit. A full
  disk gives `SQLITE_FULL` and a 500 on each write, while `/ready` stays up.
- **No move from SQLite to PostgreSQL.** No tool moves data from SQLite to PostgreSQL.
- **SQLite binaries in each image.** The API image holds the `better-sqlite3` prebuilt
  binaries (about 28 MB), also for PostgreSQL projects. "Remove SQLite" in
  `DEVELOPMENT.md` removes them.
