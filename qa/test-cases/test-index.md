# QA Test Suite Index

The suite tests the to-do page of the Vue 3 SPA (`apps/app`) against the NestJS API (`apps/api`)
in a real browser. An agent runs the cases with the `agent-browser` CLI. `qa/prompt.md` gives
the procedure. The API e2e tests (`pnpm test:e2e`) are a different suite. They use Vitest and do
not open a browser.

## The app under test

The app has one page and no sign-in. The page has these parts:

- The heading "Todos".
- The input "New to-do title" with the placeholder "What needs to be done?". It has
  `maxlength="255"`.
- The button "Add".
- An inline error (`role="alert"`). It shows the API message and, when known,
  `(request id: <id>)`.
- The list. Each row has a checkbox "Mark <title> as done", the title, and an icon button
  "Delete <title>". A done row shows its title with a line through it.
- The footer summary: `<N> items · <M> done`, `1 item · <M> done`, or `Loading…` while the list
  loads.

## Prerequisites

- The database and Redis of the selected configuration run, and the migrations are applied
  (`pnpm db:migrate` in `apps/api`). PostgreSQL needs a running server. SQLite
  (`DATABASE_URL=file:<path>`) needs no server. Redis must run only when `QUEUE_ENABLED` is
  `true` (the default).
- The API runs at `API_URL`. The app runs at `APP_URL`. `pnpm dev` at the repository root starts
  both. "Set up `pnpm dev`" below gives the steps.
- `agent-browser` is installed (`npm i -g agent-browser && agent-browser install`).
- `node qa/scripts/todos.mjs check` exits with code 0. It checks that the API answers and that
  the list has 70 to-dos or fewer. On the `pnpm dev` stack, it also checks the API base URL of
  the app and the CORS origins of the API.
- `RATE_LIMIT_MAX` in `apps/api/.env` is 100 or more. One run sends fewer than 100 requests to
  each route in one minute.

| Stack                      | `APP_URL`               | `API_URL`               | `VITE_API_BASE_URL`                         | `CORS_ALLOWED_ORIGINS`                     |
| -------------------------- | ----------------------- | ----------------------- | ------------------------------------------- | ------------------------------------------ |
| `pnpm dev` (the default)   | `http://localhost:8080` | `http://localhost:3000` | `http://localhost:3000` in `apps/app/.env`  | `http://localhost:8080` in `apps/api/.env` |
| `docker-compose.local.yml` | `http://localhost`      | `http://localhost/api`  | `/api`, a build argument of the `app` image | `http://localhost` in `.env.local`         |

Export `APP_URL` and `API_URL` before you run `qa/scripts/todos.mjs` against the local compose
stack. The script treats an `API_URL` with no path as the `pnpm dev` stack.

### Set up `pnpm dev`

1. Copy `apps/app/.env.example` to `apps/app/.env`. Keep `VITE_API_BASE_URL=http://localhost:3000`.
   Do not add `/api`. Only the nginx of the local compose stack strips `/api`.
2. In `apps/api/.env`, make sure that `CORS_ALLOWED_ORIGINS` holds `http://localhost:8080`, and
   that `RATE_LIMIT_MAX` is 100 or more.
3. Select the database. For a run with no server, set `DATABASE_URL=file:./data/dev.db` and
   `QUEUE_ENABLED=false` in `apps/api/.env`.
4. Run `pnpm --filter @fullstack/api build`. Then run `pnpm --filter @fullstack/api db:migrate`.
5. Run `pnpm dev` at the repository root.
6. Run `node qa/scripts/todos.mjs check`.

Restart `pnpm dev` after each change to an env file. Vite and the API read the env files only at
start. The check reads the files, not the running processes. Thus a check can pass while the page
still uses an old value.

## Run ID and data

Fix a **run ID** one time, at the start of a run. Use the current date and time in the form
`YYYYMMDD-HHmm`, for example `20261214-1430`. Replace every `{RUN}` placeholder in every area
file with this run ID.

- Every title that the suite makes starts with `QA {RUN}`. Thus the rows of a run are easy to
  find, and two runs never share a row.
- The list is global. It can hold rows from manual use of the app. Do not assume that the list is
  empty. Assert the change of the summary from a baseline, not an absolute count.
- The run deletes its rows at the end (`node qa/scripts/todos.mjs cleanup {RUN}`). Cleanup
  deletes only titles that contain `QA {RUN}`.

## Area files

Run the files in this order. Each file starts from a fresh page load, and uses no row of an
earlier file.

| File             | Cases                    | Scope                                                       |
| ---------------- | ------------------------ | ----------------------------------------------------------- |
| `test-todos.md`  | TODO-001 to TODO-010     | Load, add, trim, toggle, delete, reload, summary, keyboard  |
| `test-input.md`  | INPUT-001 to INPUT-007   | Title length, control characters, HTML, Unicode, IME, races |
| `test-errors.md` | ERR-001 to ERR-008       | Unreachable API, 5xx, 502 page, 404 rows, busy states       |

## Helpers

Read `test-helpers.md` before you run an area file. It defines these procedures:

- `open-app`: load the page and wait for the list.
- `read-summary`: read the footer counts.
- `api-create`, `api-delete`, `api-find`: change or read the data through the API, outside the
  page.
- `stub-fetch` and `restore-fetch`: change the answer or the timing of one kind of request in
  the page.
- `count-requests`: count the API requests of one method.
- `read-request`: read the body and the headers of one request.

`test-helpers.md` also gives the rules for `eval` scripts.

## Known bugs

These cases assert the correct behavior of a known bug. They fail until the bug is fixed. Each
case has the line "Observed when written". Record them as FAIL:

- None.

## Explicit exclusions

The suite does not test these items:

- The 10 s request timeout (`REQUEST_TIMEOUT_MS`). A fetch stub cannot see the abort signal of
  the client. The unit tests of `apps/app` cover it.
- The 100-row cap of `GET /v1/todos`. The API e2e tests cover it.
- The queue worker. It has no surface in the page.
- The rate limit (429). A test of it blocks the API for one minute for every user on the machine.

## Operational caveats

- **Session.** Use the session `qa-{RUN}` in every `agent-browser` command
  (`--session qa-{RUN}`). Never use the default session. Other agents share it.
- **Refs.** Take a new `snapshot -i` after each change to the list. A ref from an old snapshot
  can point at a row that moved.
- **Selectors.** Use the accessible names: "New to-do title", "Add", "Mark <title> as done" and
  "Delete <title>". Titles are unique in a run, so each name finds one element.
- **Checkbox state.** The checkbox is a reka-ui button with `role="checkbox"`. Read its state
  from `aria-checked` (`"true"` or `"false"`).
- **429.** A 429 (Too Many Requests) is a real failure. Record a FAIL with the route and the text
  `The API rate limit is on.`
- **Dialogs.** No case opens a browser dialog. If an alert, a confirm, or a prompt opens, record
  a FAIL with the reason "script executed". Then dismiss the dialog.

## Reports

Each run makes these files:

- The report: `qa/reports/{RUN}/report.md`
- One screenshot for each case: `qa/reports/{RUN}/screenshots/<case-id>.png`
- One more screenshot for each failed assertion:
  `qa/reports/{RUN}/screenshots/<case-id>-fail-<step>.png`

There is no separate verification pass. One run of the suite is both the execution and the
record.
