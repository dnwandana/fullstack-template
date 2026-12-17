# Development

This file tells you how to change the project: the daily work, a new feature, a removed feature,
the QA suite, and the agent skills. The facts and the invariants stay in `AGENTS.md`,
`apps/api/AGENTS.md`, and `apps/app/AGENTS.md`. Setup and the script list are in
[`README.md`](README.md).

## Daily work

1. Start the database server and Redis that `apps/api/.env` needs. SQLite
   (`DATABASE_URL=file:<path>`) needs no server. With `QUEUE_ENABLED=false`, Redis is not
   necessary. See "Prerequisites" in `README.md`.
2. Run `pnpm dev`. The app runs on `http://localhost:8080`. The API runs on
   `http://localhost:3000`.
3. Make the change. Use the table in "Changes that need more changes".
4. Run the checks in "Before you hand over a change".

### Changes that need more changes

| When you change                                                              | Also do this                                                                                                |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| A route, a Zod schema, or a response                                         | Run `pnpm openapi`. Keep both generated files: `apps/api/openapi.json` and `apps/app/src/api/schema.d.ts`.  |
| A table in `apps/api/src/db/schema.ts` or `apps/api/src/db/schema.sqlite.ts` | Change both schema files together. Follow "Change the database".                                            |
| A route verb that no route used before                                       | Add the verb to the CORS methods in `configureApp` (`apps/api/src/configure-app.ts`).                       |
| A public path outside `/v1/`                                                 | Add an edge rule in `nginx/templates/api.conf.template`.                                                    |
| An API environment variable                                                  | Change the six places that `AGENTS.md` names.                                                               |
| Page text, an accessible name, or an error message                           | Change the cases in `qa/test-cases/`.                                                                       |
| The Node version or the pnpm version                                         | Change every place that `AGENTS.md` names.                                                                  |
| The CSP of the app                                                           | Change `apps/app/nginx.conf` and `nginx/templates/app.conf.template`.                                       |
| A dependency                                                                 | Use `pnpm --filter <package> add`. Do not lower the settings in `pnpm-workspace.yaml` to install a package. |

### Change the database

1. Edit `apps/api/src/db/schema.ts`. Give each column its SQL name.
2. Make the same change in `apps/api/src/db/schema.sqlite.ts`. Use the same SQL names. Use
   only the SQLite-safe features that `AGENTS.md` names.
3. Run `pnpm --filter @fullstack/api db:generate`. It writes one SQL file to each migration
   folder.
4. Read the new SQL file in `apps/api/drizzle/`. Look for a `DROP` or a rename that loses
   data.
5. Read the new SQL file in `apps/api/drizzle-sqlite/`. Look for a `DROP` or a rename that
   loses data.
6. Run `pnpm --filter @fullstack/api exec vitest run src/db/schema-parity.spec.ts`.
7. Run `pnpm --filter @fullstack/api build`.
8. Run `pnpm --filter @fullstack/api db:migrate`.

Do not edit or delete a migration that a database already has. Add a new migration instead.

### Before you hand over a change

Run these commands from the repository root:

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm openapi:check
```

For a change to the page, also run the QA suite. See "Run the QA suite".

## Add a feature

The example name is `notes`. Use the to-do feature as the model for each file.

### API

1. Add the table to `apps/api/src/db/schema.ts` and to `dbSchema`.
2. Add the same table to `apps/api/src/db/schema.sqlite.ts` and to `sqliteDbSchema`. Then
   follow "Change the database".
3. Make the folder `apps/api/src/notes/` with these files:
   - `notes.schemas.ts`: the Zod schemas for every body, param, and response. Bodies use
     `z.strictObject`.
   - `notes.repository.ts`: the abstract class `NotesRepository`. It is the injection token
     and the contract.
   - `pg-notes.repository.ts`: `PgNotesRepository`, the PostgreSQL queries.
   - `sqlite-notes.repository.ts`: `SqliteNotesRepository`, the SQLite queries.
   - `notes.repository.provider.ts`: one `const` factory provider. It returns the class for
     the dialect of the injected database (`isSqliteDatabase`). Keep it in its own file.
     A provider beside the abstract class gives an import cycle. Copy
     `todos.repository.provider.ts`.
   - `notes.service.ts`: the logic.
   - `notes.controller.ts`: HTTP only. `@Controller('notes')` gives `/v1/notes`, because the
     default version is `1`.
   - `notes.module.ts`: the module. It uses the provider.
4. Add `NotesModule` to the `imports` of `AppModule` (`apps/api/src/app.module.ts`).
5. Add unit tests beside the code (`*.spec.ts`).
6. Add a test of `SqliteNotesRepository` on a temp SQLite file with the real
   `drizzle-sqlite/` migrations. Copy `sqlite-todos.repository.spec.ts`.
7. Add an e2e test in `apps/api/test/notes.e2e-spec.ts`. Empty the new table in both
   branches of `resetState` (`apps/api/test/utils.ts`).
8. Add the routes to the table in `apps/api/README.md`.
9. Run `pnpm openapi`.

### Worker job

Do these steps only when the feature needs a background job. The queue is optional. With
`QUEUE_ENABLED=false`, no queue module and no processor loads.

1. Add `notes.queue.ts` with the queue name, the job name, the payload type, and one
   `const` queue module. Copy the shape of `todos/todos.queue.ts`.
2. Add `notes.queue-when-enabled.ts` with one `const` that wraps the queue module in
   `ConditionalModule.registerWhen(…, 'QUEUE_ENABLED')`. Copy
   `todos/todos.queue-when-enabled.ts`. Import this `const` in `NotesModule`.
3. Inject the `Queue` with `@Optional()` in the service. Add no job when there is no
   queue.
4. Put only the row id in the payload.
5. Use a job id with no `:` that is not an integer.
6. Add a processor. Make it idempotent. Treat a missing row as done.
7. Add a worker module with the queue module and the processor. Copy
   `worker/todos-worker.module.ts` (`TodosWorkerModule`). Import it in `WorkerModule` in the
   same way as `TodosWorkerModule`. Do not import `NotesModule` there.
8. Empty the new queue in `resetState`, only when the queue token resolves.
9. Add the queue to the "Worker" section of `apps/api/README.md`.

### App

1. Add `apps/app/src/api/notes.ts` with the type and the calls. Use `api/client.ts` and
   `api/http.ts`.
2. Add `apps/app/src/composables/useNotes.ts`. The composable holds the state and calls
   `api/notes.ts`.
3. Add `apps/app/src/components/NoteList.vue`. The component holds no HTTP call.
4. Show the component in `apps/app/src/App.vue`. The app has no router. A second page needs a
   router first.
5. Add a shadcn-vue component only when you need it:
   `pnpm dlx shadcn-vue@latest add <name> --cwd apps/app`. The files go into
   `src/components/ui/`.
6. Add tests in `__tests__/`. Each test mocks the layer below the unit under test.

### QA suite

1. Add `qa/test-cases/test-notes.md`. Copy the format of `test-todos.md`.
2. Add the file and its case ids to `qa/test-cases/test-index.md`.
3. Add a helper to `qa/scripts/` if the cases need data through the API.

## Remove a feature

Use these steps to remove the to-do feature after a new feature replaces it. Add the new
feature first, because the health check and the e2e setup use the todos queue.

1. Move the Redis ping of `RedisHealthIndicator` (`apps/api/src/health/health.indicators.ts`)
   to the queue of the new feature. Change the `TodosQueueWhenEnabled` import in
   `apps/api/src/health/health.module.ts` to the `const` of the new feature.
2. Remove `TodosWorkerModule` from `WorkerModule`. Delete
   `apps/api/src/worker/todos-worker.module.ts`.
3. Remove `TodosModule` from `AppModule`.
4. Delete `apps/api/src/todos/`.
5. Remove the table from `apps/api/src/db/schema.ts` and `dbSchema`, and from
   `apps/api/src/db/schema.sqlite.ts` and `sqliteDbSchema`. Follow "Change the database".
   Each new migration drops the table and its data.
6. Remove the todos table from both branches of `resetState`, and remove the todos queue.
   Change the queue name in the error message of `apps/api/test/global-setup.ts`.
7. Delete `apps/api/test/todos.e2e-spec.ts` and `apps/api/test/todos.repository.e2e-spec.ts`.
   Change the other tests that name todos. Run `git grep -il todo -- apps/api` to find them.
8. Remove a verb from the CORS methods only when no other route uses it.
9. Run `pnpm openapi`.
10. Delete `api/todos.ts`, `composables/useTodos.ts`, `components/TodoList.vue`, and their
    tests in `apps/app/src/`. Change `App.vue` and the `<title>` in `apps/app/index.html`.
11. Delete the vendored components in `apps/app/src/components/ui/` that no file imports.
12. Delete `qa/test-cases/test-todos.md`, `test-input.md`, `test-errors.md`, and
    `qa/scripts/todos.mjs`. Change `qa/test-cases/test-index.md` and `qa/prompt.md`.
13. Change the docs: the routes and the worker in `apps/api/README.md`, the "Known limits" in
    `README.md`, and the facts about todos in the `AGENTS.md` files.
14. Run `git grep -il todo`. Only the files in `apps/api/drizzle/` and
    `apps/api/drizzle-sqlite/` can still name todos.
15. Run the checks in "Before you hand over a change".

The old jobs of the todos queue stay in Redis. They do no harm, because no worker reads them.

## Rename the to-do feature

1. Rename `apps/api/src/todos/` and its classes. Change the table in `src/db/schema.ts` and in
   `src/db/schema.sqlite.ts`.
2. Run `pnpm --filter @fullstack/api db:generate`. Keep the new SQL files in `apps/api/drizzle/` and
   `apps/api/drizzle-sqlite/`.
3. Change the imports of `TodosQueueModule`, `TodosQueueWhenEnabled`, `TODOS_QUEUE`, and
   `TodoProcessor` in `health/health.module.ts`, `health/health.indicators.ts`,
   `worker/worker.module.ts`, and `worker/todos-worker.module.ts`. `/ready` pings Redis through
   this queue.
4. Add each new route verb to the CORS methods in `configure-app.ts`.
5. Run `pnpm openapi`. It writes `apps/api/openapi.json` and `apps/app/src/api/schema.d.ts`.
6. Rename `api/todos.ts`, `composables/useTodos.ts`, and `components/TodoList.vue` in
   `apps/app/src/`.
7. Change the unit tests and the e2e tests.
8. Change the cases in `qa/test-cases/` and the helper in `qa/scripts/`.
9. Add an edge rule in `nginx/templates/api.conf.template` for each new public path outside
   `/v1/`.
10. Run the checks in "Before you hand over a change".

## Remove SQLite

Use these steps when a project uses PostgreSQL only. The project then drops the cost of
the second dialect: two schemas, two migration folders, two repositories, and about 28 MB
of binaries in the image.

1. Delete `apps/api/src/db/schema.sqlite.ts`, `apps/api/drizzle.sqlite.config.ts`, and
   `apps/api/drizzle-sqlite/`.
2. Delete `apps/api/src/db/sqlite.ts` and its spec.
3. Delete `apps/api/src/todos/sqlite-todos.repository.ts` and its spec.
4. Remove the SQLite branch from `apps/api/src/todos/todos.repository.provider.ts`. The
   provider then always gives `PgTodosRepository`.
5. Remove the SQLite branches from `apps/api/src/db/db.module.ts`, `apps/api/src/migrate.ts`,
   `apps/api/src/health/health.indicators.ts`, and `resetState` in `apps/api/test/utils.ts`.
   Remove the SQLite branch from the "updates the given fields" test in
   `apps/api/test/todos.repository.e2e-spec.ts`.
6. Change `toTodo` in `apps/api/src/todos/todos.repository.ts` to take `TodoRow` only.
   Remove the `SqliteTodoRow` import.
7. Remove the `file:` rules from `apps/api/src/db/dialect.ts` and from
   `apps/api/src/config/env.ts`.
8. Delete `apps/api/src/db/schema-parity.spec.ts` and
   `apps/api/src/sqlite-queue-off.spec.ts`. Remove the SQLite cases from the other specs.
9. Change the `db:generate` script in `apps/api/package.json` to `drizzle-kit generate`.
   Remove `drizzle-sqlite` from the `files` field of `apps/api/package.json`.
10. Remove the `drizzle-sqlite` line and the `/app/data` folder from `apps/api/Dockerfile`.
    Remove the `app_data` volume and the SQLite comments from `docker-compose.yml` and
    `docker-compose.local.yml`.
11. Run `pnpm --filter @fullstack/api remove better-sqlite3 @types/better-sqlite3`.
12. Change the docs: the SQLite facts in the `AGENTS.md` files, `README.md`,
    `apps/api/README.md`, `qa/test-cases/test-index.md`, and this file. Remove the SQLite
    comments from `.env.example` and `apps/api/.env.example`. Remove the SQLite rules from
    `.gitignore`, `apps/api/.gitignore`, and `.dockerignore`.
13. Run the checks in "Before you hand over a change".

## Run the QA suite

`qa/` holds a browser test plan in plain language. An agent runs it with the `agent-browser`
CLI against the running app and API.

1. Install the `agent-browser` CLI. The suite was written against version `0.45.0`.
2. Set up and start `pnpm dev`. "Set up `pnpm dev`" in `qa/test-cases/test-index.md` gives the
   steps and the values of `VITE_API_BASE_URL` and `CORS_ALLOWED_ORIGINS`.
3. Tell the agent to follow `qa/prompt.md`. Add `--headed` to see the browser.

The report goes to `qa/reports/<RUN>/report.md`. Git ignores `qa/reports/`.

## Agent skills

A skill gives a coding agent instructions for one type of task. The agent loads a skill only
when the task needs it. Git ignores `.agents/`, `.claude/`, and `skills-lock.json`, so each
developer installs the skills on their own machine.

### Recommended skills

| Skill               | Source                      | Use it for                                                   |
| ------------------- | --------------------------- | ------------------------------------------------------------ |
| `nestjs`            | `nestjs/agent-skills`       | The module system, the docs map, and common agent mistakes   |
| `nestjs-feature`    | `nestjs/agent-skills`       | Controllers, services, validation, status codes, request IDs |
| `nestjs-data`       | `nestjs/agent-skills`       | `@nestjs/drizzle`, schemas, migrations, transactions         |
| `nestjs-testing`    | `nestjs/agent-skills`       | Unit tests and e2e tests with `@nestjs/testing` and Vitest   |
| `nestjs-production` | `nestjs/agent-skills`       | Config, logs, health checks, rate limits, OpenAPI, shutdown  |
| `nestjs-auth`       | `nestjs/agent-skills`       | Sign-in, sessions, and permissions, when a project adds auth |
| `shadcn-vue`        | `unovue/shadcn-vue`         | The components in `apps/app/src/components/ui/`              |
| `agent-browser`     | `vercel-labs/agent-browser` | The `qa/` suite, and checks of a UI change in a real browser |

### Install the skills

The [`skills`](https://github.com/vercel-labs/skills) CLI installs the skills into
`.agents/skills/`. It also writes `skills-lock.json`, which records the source commit of each
skill. Run the commands from the repository root:

```sh
pnpm dlx skills add nestjs/agent-skills --skill '*'
pnpm dlx skills add unovue/shadcn-vue --skill shadcn-vue
pnpm dlx skills add vercel-labs/agent-browser --skill agent-browser
```

The CLI asks for the agents that you use. For Claude Code, it adds links in `.claude/skills/`.

### Update the skills

1. Run `pnpm dlx skills check` to see the skills that have a newer commit.
2. Read the changes in the source repository before you update. Look at the `allowed-tools` line
   in `SKILL.md`. That line approves shell commands for the agent before the agent runs them.
3. Run `pnpm dlx skills update`.

### Where a skill and this repository disagree

The skills are general. Follow the `AGENTS.md` files when a skill gives a different instruction.

| Skill                           | The skill says                                               | This repository                                                                 |
| ------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| All NestJS skills, `shadcn-vue` | `npm i` and `npx`                                            | pnpm only. Use `pnpm --filter <package> add` or `exec`.                         |
| `nestjs`                        | Start a project with `nest new`                              | The project exists. Follow its layout.                                          |
| `nestjs-data`                   | `drizzle-orm@rc` (v1) and `drizzle-kit@rc`                   | `drizzle-orm` stays on 0.45. `drizzle-kit` is on 0.31.                          |
| `nestjs`, `nestjs-production`   | Tell the user to run `npx @nestjs/observe link`              | The API logs through `nestjs-pino`. It does not use NestJS Observe.             |
| `shadcn-vue`                    | Run `npx shadcn-vue@latest`                                  | Use `pnpm dlx shadcn-vue@latest <command> --cwd apps/app`.                      |
| `shadcn-vue`                    | `Field`, `InputGroup`, and `data-icon` from the newer styles | `components.json` sets `style: "default"`. Check that a component exists first. |

Know these two points about the `shadcn-vue` skill before you install it:

- The skill runs `npx shadcn-vue@latest info --json` each time it loads. The agent does not
  choose this command, so a rule in `AGENTS.md` cannot change it to `pnpm dlx`.
- `npx` does not read `pnpm-workspace.yaml`. Thus `minimumReleaseAge` and the other
  supply-chain settings do not apply to this command.

## Troubleshooting

- **The page shows "Cannot GET /api/v1/todos".** `VITE_API_BASE_URL` in `apps/app/.env` has a
  path. In `pnpm dev`, set it to `http://localhost:3000`. Then restart Vite.
