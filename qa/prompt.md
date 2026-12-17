# Run the QA suite

Run the QA test suite for the to-do page of the Vue 3 SPA (`apps/app`) against its NestJS API
(`apps/api`). Drive the browser with the `agent-browser` CLI. One agent runs all cases, in one
browser session, one case at a time. The list of to-dos is global, so parallel runs change each
other's counts. Do not split the run.

This prompt writes `<RUN>` for the run ID. The area files write `{RUN}` for the same value.

## 1. Input

- Optional: `--headed`. Without it, the browser runs headless.
- Optional: `APP_URL` and `API_URL`. The defaults are `http://localhost:8080` and
  `http://localhost:3000`. `test-cases/test-index.md` gives the values for the local compose
  stack.

## 2. Before you start

1. Run `agent-browser skills get core` and read it. The guide matches the installed version of
   the CLI.
2. Read `qa/test-cases/test-index.md` in full. Then read `qa/test-cases/test-helpers.md`.
3. Export `APP_URL` and `API_URL` when the input gives values that are not the defaults. Then run
   `node qa/scripts/todos.mjs check`. If it exits with code 1, stop and give its error to the
   user. Do not start the run. On the `pnpm dev` stack, the check also reads
   `VITE_API_BASE_URL` of the app and the CORS origins of the API.
4. Run `curl -s -o /dev/null -w '%{http_code}' <APP_URL>`. If the result is not `200`, stop and
   tell the user to start `pnpm dev` or the local compose stack.
5. Fix the run ID. Use the current date and time in the form `YYYYMMDD-HHmm`, for example
   `20261214-1430`. If `qa/reports/<RUN>/` exists, use the next minute.
6. Open the browser in a session of its own: `agent-browser --session qa-<RUN> open <APP_URL>`.
   Add `--headed` if the input has it. Use `--session qa-<RUN>` in every `agent-browser`
   command.
7. Run `agent-browser --session qa-<RUN> wait --fn "!document.body.innerText.includes('Loading…')"`.
   Then run `agent-browser --session qa-<RUN> snapshot`. If an alert shows, stop and give its
   text to the user. Do not start the run. An alert such as `Cannot GET /api/v1/todos` on the
   `pnpm dev` stack means that the page uses a `VITE_API_BASE_URL` with `/api`. If step 3 passed,
   `apps/app/.env` is correct, but Vite started before the change. Tell the user to restart
   `pnpm dev`. "Set up `pnpm dev`" in `test-cases/test-index.md` gives the correct values.
8. Write down the start time, in the form `YYYY-MM-DD HH:mm`.

## 3. For each area file

Run the area files in the order of the index: `test-todos.md`, `test-input.md`,
`test-errors.md`. For each file:

- Do the File Setup one time, before its first test case.
- For each test case, do the Pre-condition. Then do the Steps in order.
- Use `snapshot -i` to read the page. Do not use a screenshot to find an element or to check that
  the page loaded.
- Check each "Assert" item. Check the value that the item names, for example an attribute, a
  text, or a request count.
- At the end of each case, take one screenshot:
  `agent-browser screenshot qa/reports/<RUN>/screenshots/<case-id>.png`.
- If an assertion fails, take a screenshot at once:
  `qa/reports/<RUN>/screenshots/<case-id>-fail-<step>.png`. Record the failure. Then continue
  with the next assertion. Do not stop the run.
- If a later case needs a row that a failed case did not make, record that case as FAIL with the
  reason `Pre-condition not met: <case-id> failed.`
- A 429 (Too Many Requests) is a real failure. Record a FAIL with the route and the text
  `The API rate limit is on.`
- If a browser dialog (alert, confirm or prompt) opens, record a FAIL with the reason
  "script executed". Then run `agent-browser dialog dismiss`.

There is no separate verification pass. One run is both the execution and the record of the
results.

## 4. At the end

1. Run `agent-browser --session qa-<RUN> close`.
2. Run `node qa/scripts/todos.mjs cleanup <RUN>`. Record the number of deleted rows in the notes.
3. Write the report to `qa/reports/<RUN>/report.md`, in the format of section 5.
4. Give the user the report path and the totals line, for example
   `25 cases. 24 PASS. 1 FAIL.`

## 5. The report format

- The header lines `- Run:`, `- App:`, `- API:`, `- Browser:`, `- Start:` and `- End:`. Write the
  times in the form `YYYY-MM-DD HH:mm`. For `- Browser:`, write the output of
  `agent-browser --version` and `headless` or `headed`.
- The totals line under the header.
- The table `| Case | Result |` under `## Results`, with one row for each case. The result is
  `PASS` or `FAIL`. Do not use another value.
- The optional section `## Notes`, for environment deviations, the cleanup count, and findings.
- The section `## Results per test case`. It has one `### <area file>` heading for each area file,
  in run order. Under it, each case has a `#### <ID> — <title>` section, with the title of the
  area file.

For each test case, list:

- PASS or FAIL
- the assertions that you checked
- for a FAIL, each assertion that failed, with the value that you saw
- each assertion that you could not check, with the reason
- the links to its screenshots

The report is in `qa/reports/<RUN>/`, so each screenshot link starts with `screenshots/`.

This example shows the format:

```md
# QA Run 20261214-1430

- Run: 20261214-1430
- App: http://localhost:8080
- API: http://localhost:3000
- Browser: agent-browser 0.45.0, headless
- Start: 2026-12-14 14:31
- End: 2026-12-14 14:52

25 cases. 24 PASS. 1 FAIL.

## Results

| Case      | Result |
| --------- | ------ |
| TODO-001  | PASS   |
| INPUT-002 | FAIL   |

## Notes

- Cleanup deleted 12 to-dos of run 20261214-1430.

## Results per test case

### test-todos.md

#### TODO-001 — The page loads

**Result: ✅ PASS**

Assertions checked (all passed):

- The tab title is "Todos".
- The input "New to-do title" shows, with the placeholder "What needs to be done?".
- No element with `role="alert"` shows.

Screenshots: [TODO-001](screenshots/TODO-001.png)

### test-input.md

#### INPUT-002 — A control character shows the API message

**Result: ❌ FAIL**

Assertions checked. "Failed" names each assertion that failed. "Not checked" names each
assertion that I could not check. All other assertions passed:

- The page sent 1 POST request. It answered 400.
- The input has `aria-invalid="true"`.

Failed:

- The alert text is `title: Invalid input`, not
  `title: Title must not contain control characters`. See INPUT-002-fail-4.png.

Not checked:

- None.

Screenshots: [INPUT-002](screenshots/INPUT-002.png),
[INPUT-002-fail-4](screenshots/INPUT-002-fail-4.png)
```
