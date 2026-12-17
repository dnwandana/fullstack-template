# Helper Procedures

The area files refer to these procedures by name. Run every browser command with the session of
the run: `agent-browser --session qa-{RUN} <command>`. The examples below omit `--session` for
brevity. Add it to each command.

---

## open-app

**Purpose:** Load the page with a fresh state.

**Steps:**

1. Run `agent-browser open <APP_URL>`. If the page is open, run `agent-browser reload`.
2. Run `agent-browser wait --fn "!document.body.innerText.includes('Loading…')"`.
3. Run `agent-browser snapshot -i`.

**Result:** The heading "Todos", the input "New to-do title" and the button "Add" show. The
summary is not `Loading…`. A reload removes every `stub-fetch` stub.

---

## read-summary

**Purpose:** Read the counts of the footer summary.

**Steps:**

1. Run this command:

   ```bash
   agent-browser eval "document.querySelector('main').innerText.match(/(\\d+) items? · (\\d+) done/).slice(1, 3).join(',')"
   ```

2. The output is `<total>,<done>`. Assign the values to the variables that the calling case
   names, for example `TOTAL_0` and `DONE_0`.

**Result:** Two integers. If the match fails, the summary shows another text. Record what the
footer shows.

---

## api-create

**Purpose:** Create a to-do outside the page. The page does not show it until the next load.

**Input:** `TITLE`.

**Steps:**

1. Run `node qa/scripts/todos.mjs create "TITLE"`.
2. Assign the printed id to the variable that the calling case names.

---

## api-delete

**Purpose:** Delete a to-do outside the page. The page still shows the row.

**Input:** `ID`.

**Steps:**

1. Run `node qa/scripts/todos.mjs delete ID`.

**Result:** The command prints `204`.

---

## api-find

**Purpose:** Read the stored state of a row through the API. Use it to check that the page
sent the correct data.

**Input:** `TITLE`.

**Steps:**

1. Run `node qa/scripts/todos.mjs find "TITLE"`.

**Result:** The command prints the id and exits with code 0. It exits with code 1 when no row has
the exact title.

---

## stub-fetch

**Purpose:** Change the answer or the timing of the API requests of one HTTP method in the page.
The app calls `globalThis.fetch` for each request, so the stub applies from the next request.

**Input:** `METHOD` (`GET`, `POST`, `PATCH` or `DELETE`) and one `ACTION`.

**Steps:**

1. Run this command. Replace `METHOD` and `ACTION`:

   ```bash
   agent-browser eval --stdin <<'EOF'
   window.__realFetch ??= window.fetch
   window.fetch = async (input, init) => {
     // Do not copy a Request into a new Request. The copy reads its body, and the real fetch then fails.
     const request = input instanceof Request ? input : new Request(input, init)
     if (request.method === "METHOD" && request.url.includes("/v1/todos")) {
       ACTION
     }
     return window.__realFetch(input, init)
   }
   "stubbed"
   EOF
   ```

**Actions:**

- `delay-3s`: `await new Promise((resolve) => setTimeout(resolve, 3000))`. The request then
  goes to the API.
- `json-500`:

  ```js
  return new Response(
    JSON.stringify({
      statusCode: 500,
      error: "Internal Server Error",
      message: "Internal server error",
      requestId: "qa-request-500",
    }),
    { status: 500, headers: { "Content-Type": "application/json" } },
  )
  ```

- `html-502`:

  ```js
  return new Response("<html><body>502 Bad Gateway</body></html>", {
    status: 502,
    headers: { "Content-Type": "text/html" },
  })
  ```

**Result:** The command prints `"stubbed"`.

---

## restore-fetch

**Purpose:** Remove the stub of `stub-fetch` with no reload.

**Steps:**

1. Run `agent-browser eval "window.fetch = window.__realFetch ?? window.fetch; 'restored'"`.

---

## count-requests

**Purpose:** Count the API requests of one method that the page sent.

**Input:** `METHOD`.

**Steps:**

1. Before the action: run `agent-browser network requests --clear`.
2. After the action: run `agent-browser network requests --method METHOD --filter /v1/todos`.
3. Count the listed requests.

**Result:** The number of requests with that method since step 1. Each line shows the request
id in brackets, the URL, and the status. A request that a `stub-fetch` stub answered does not
show.

---

## read-request

**Purpose:** Read the body and the headers of one request.

**Input:** `REQUEST_ID`, from the brackets of a `count-requests` line.

**Steps:**

1. Run `agent-browser network request REQUEST_ID --json`. The text form prints only the URL.
2. Read `data.postData` for the request body. Read `data.responseHeaders` for the response
   headers, for example `X-Request-Id`.

**Caution:** Do this before the next reload. A reload removes the request details.

---

## Rules for `eval`

- Put a script with a `const` or a `let` inside an arrow function:
  `(() => { const input = …; return "sent" })()`. All `eval` calls of one page share one global
  scope. A second top-level `const input` in the same page gives a `SyntaxError`.
- Use `eval --stdin` with a quoted heredoc (`<<'EOF'`) for a script with quotes.
