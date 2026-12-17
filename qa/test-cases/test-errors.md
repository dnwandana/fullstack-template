# Error and Busy-State Tests

## File Setup

1. Run `api-create` with `QA {RUN} Err Toggle`. Assign the id to `ID_TOGGLE`.
2. Run `api-create` with `QA {RUN} Err Delete`. Assign the id to `ID_DELETE`.
3. Run `api-create` with `QA {RUN} Err Busy`. Assign the id to `ID_BUSY`.
4. Run `open-app`. Run `read-summary` and assign the values to `TOTAL_0` and `DONE_0`.

Every case that uses `stub-fetch` ends with `restore-fetch`, also when an assertion fails.

---

## ERR-001 — The page shows an error when the API cannot be reached at load

**Pre-condition:** File Setup is complete.

**Steps:**

1. Run `agent-browser network route "<API_URL>/v1/todos*" --abort`.
2. Run `agent-browser reload`.
3. Run `agent-browser wait '[role="alert"]'`.
4. Run `agent-browser network unroute`.
5. Run `open-app`.

**Assert:**

- After step 3, the alert text is `Cannot reach the API`, with no request id.
- After step 3, the list is empty, and the summary is `0 items · 0 done`.
- After step 3, the "Add" button is enabled.
- After step 5, no alert shows. `read-summary` gives `TOTAL_0` and `DONE_0`.

---

## ERR-002 — A 500 answer shows the message and the request id

**Pre-condition:** ERR-001 is complete.

**Steps:**

1. Run `stub-fetch` with `POST` and `json-500`.
2. Fill the input "New to-do title" with `QA {RUN} Err 500`.
3. Click "Add".
4. Run `agent-browser wait '[role="alert"]'`.
5. Run `restore-fetch`.
6. Click the checkbox "Mark QA {RUN} Err Toggle as done".
7. Wait until the checkbox has `aria-checked="true"`.

**Assert:**

- After step 4, the alert text is
  `Internal server error (request id: qa-request-500)`.
- After step 4, the input has `aria-invalid="true"`. It still holds `QA {RUN} Err 500`.
- After step 4, no row `QA {RUN} Err 500` shows.
- After step 7, no alert shows. A successful request on a row clears the error.
- `read-summary` gives `TOTAL_0` and `DONE_0 + 1`.

**Cleanup:** Fill the input with an empty string.

---

## ERR-003 — A 502 page that is not JSON shows the HTTP status

**Pre-condition:** ERR-002 is complete.

**Steps:**

1. Run `stub-fetch` with `POST` and `html-502`.
2. Fill the input "New to-do title" with `QA {RUN} Err 502`.
3. Click "Add".
4. Run `agent-browser wait '[role="alert"]'`.
5. Run `restore-fetch`.

**Assert:**

- The alert text is `Cannot reach the API (HTTP 502)`.
- The alert has no `(request id: …)` part. The stub sent no `X-Request-Id` header.
- The input has `aria-invalid="true"`. It still holds `QA {RUN} Err 502`.

**Cleanup:** Fill the input with an empty string. Run `open-app`.

---

## ERR-004 — The page cannot reach the API when the browser is offline

**Pre-condition:** ERR-003 is complete.

**Steps:**

1. Run `agent-browser set offline on`.
2. Fill the input "New to-do title" with `QA {RUN} Err Offline`.
3. Click "Add".
4. Run `agent-browser wait '[role="alert"]'`.
5. Run `agent-browser set offline off`.
6. Click "Add".
7. Wait for the text `QA {RUN} Err Offline` in the list.

**Assert:**

- After step 4, the alert text is `Cannot reach the API`. The input still holds the draft.
- After step 7, the first row is `QA {RUN} Err Offline`. No alert shows. The input is empty.
- `read-summary` gives `TOTAL_0 + 1` and `DONE_0 + 1`.

---

## ERR-005 — A toggle of a row that another client deleted removes the row

**Pre-condition:** ERR-004 is complete. The page shows `QA {RUN} Err Toggle`.

**Steps:**

1. Run `api-delete` with `ID_TOGGLE`.
2. Run `count-requests` step 1.
3. Click the checkbox "Mark QA {RUN} Err Toggle as done".
4. Run `agent-browser wait --fn "!document.body.innerText.includes('QA {RUN} Err Toggle')"`.
5. Run `count-requests` step 2 with `PATCH`.

**Assert:**

- The page sent 1 PATCH request. It answered 404.
- The row `QA {RUN} Err Toggle` does not show.
- No element with `role="alert"` shows. A 404 on a row is not an error for the user.
- `read-summary` gives `TOTAL_0` and `DONE_0`.

---

## ERR-006 — A delete of a row that another client deleted removes the row

**Pre-condition:** ERR-005 is complete. The page shows `QA {RUN} Err Delete`.

**Steps:**

1. Run `api-delete` with `ID_DELETE`.
2. Run `count-requests` step 1.
3. Click "Delete QA {RUN} Err Delete".
4. Run `agent-browser wait --fn "!document.body.innerText.includes('QA {RUN} Err Delete')"`.
5. Run `count-requests` step 2 with `DELETE`.

**Assert:**

- The page sent 1 DELETE request. It answered 404.
- The row `QA {RUN} Err Delete` does not show. No alert shows.
- `read-summary` gives `TOTAL_0 - 1` and `DONE_0`.

---

## ERR-007 — A row is disabled while its request runs

**Pre-condition:** ERR-006 is complete.

**Steps:**

1. Run `stub-fetch` with `PATCH` and `delay-3s`.
2. Click the checkbox "Mark QA {RUN} Err Busy as done".
3. At once, run `agent-browser snapshot -i`.
4. Wait until the checkbox "Mark QA {RUN} Err Busy as done" has `aria-checked="true"`.
5. Run `restore-fetch`.
6. Run `agent-browser snapshot -i`.

**Assert:**

- After step 3, the checkbox "Mark QA {RUN} Err Busy as done" and the button
  "Delete QA {RUN} Err Busy" are disabled.
- After step 3, the checkbox and the delete button of `QA {RUN} Err Offline` are enabled. Only
  the busy row is disabled.
- After step 3, the input and the "Add" button are enabled.
- After step 6, the checkbox and the delete button of `QA {RUN} Err Busy` are enabled.

---

## ERR-008 — The "Add" button is disabled while a create runs

**Pre-condition:** ERR-007 is complete.

**Steps:**

1. Run `stub-fetch` with `POST` and `delay-3s`.
2. Fill the input "New to-do title" with `QA {RUN} Err Slow`.
3. Click "Add".
4. At once, run `agent-browser snapshot -i`.
5. Wait for the text `QA {RUN} Err Slow` in the list.
6. Run `restore-fetch`.
7. Run `agent-browser snapshot -i`.

**Assert:**

- After step 4, the "Add" button is disabled. The input still holds `QA {RUN} Err Slow`.
- After step 7, the "Add" button is enabled. The input is empty.
- The first row is `QA {RUN} Err Slow`.
- `read-summary` gives `TOTAL_0` and `DONE_0 + 1`.
