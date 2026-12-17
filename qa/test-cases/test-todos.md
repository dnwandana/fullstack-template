# Todo Tests

## File Setup

Run `open-app`. Run `read-summary` and assign the values to `TOTAL_0` and `DONE_0`.

The cases of this file run in order. Each case uses the rows of the cases before it.

---

## TODO-001 — The page loads

**Pre-condition:** File Setup is complete.

**Steps:**

1. Run `agent-browser get title`.
2. Run `agent-browser snapshot -i`.

**Assert:**

- The tab title is "Todos".
- The heading "Todos" shows.
- The input "New to-do title" shows, with the placeholder "What needs to be done?" and an empty
  value.
- The button "Add" shows and is enabled.
- No element with `role="alert"` shows.
- The summary has the form `<N> items · <M> done`, or `1 item · <M> done` when N is 1.

---

## TODO-002 — Add a to-do with the "Add" button

**Pre-condition:** TODO-001 is complete.

**Steps:**

1. Fill the input "New to-do title" with `QA {RUN} Button`.
2. Click "Add".
3. Run `agent-browser wait --text "QA {RUN} Button"`.

**Assert:**

- The first row of the list is `QA {RUN} Button`. Its checkbox has `aria-checked="false"`.
- The row has the button "Delete QA {RUN} Button".
- The input is empty.
- `read-summary` gives `TOTAL_0 + 1` and `DONE_0`.
- `api-find` with `QA {RUN} Button` exits with code 0.

---

## TODO-003 — Add a to-do with Enter

**Pre-condition:** TODO-002 is complete.

**Steps:**

1. Fill the input "New to-do title" with `QA {RUN} Enter`.
2. Press Enter.
3. Run `agent-browser wait --text "QA {RUN} Enter"`.

**Assert:**

- The first row is `QA {RUN} Enter`. The second row is `QA {RUN} Button`. The list shows the
  newest row first.
- The input is empty.
- `read-summary` gives `TOTAL_0 + 2` and `DONE_0`.

---

## TODO-004 — The API trims the title

**Pre-condition:** TODO-003 is complete.

**Steps:**

1. Fill the input "New to-do title" with `   QA {RUN} Trim   ` (three spaces before and after).
2. Click "Add".
3. Run `agent-browser wait --text "QA {RUN} Trim"`.

**Assert:**

- The first row has the text `QA {RUN} Trim`, with no space at the start or at the end. Read it
  with `agent-browser get text` on the row.
- The checkbox name is "Mark QA {RUN} Trim as done".
- `api-find` with `QA {RUN} Trim` exits with code 0. The stored title has no spaces at the
  ends.
- `read-summary` gives `TOTAL_0 + 3` and `DONE_0`.

---

## TODO-005 — An empty or blank draft sends nothing

**Pre-condition:** TODO-004 is complete. The input is empty.

**Steps:**

1. Run `count-requests` step 1.
2. Click "Add" with the input empty.
3. Fill the input "New to-do title" with three spaces.
4. Press Enter.
5. Run `count-requests` step 2 with `POST`.

**Assert:**

- The page sent 0 POST requests.
- The list did not change. `read-summary` gives `TOTAL_0 + 3` and `DONE_0`.
- No element with `role="alert"` shows.
- The input is not marked `aria-invalid`.
- The input still holds the three spaces. A skipped add does not clear the draft.

**Cleanup:** Fill the input with an empty string.

---

## TODO-006 — Mark a to-do as done

**Pre-condition:** TODO-005 is complete.

**Steps:**

1. Run `count-requests` step 1.
2. Click the checkbox "Mark QA {RUN} Button as done".
3. Run `agent-browser wait --fn "document.querySelector('[aria-label=\"Mark QA {RUN} Button as done\"]').getAttribute('aria-checked') === 'true'"`.
4. Run `count-requests` step 2 with `PATCH`.

**Assert:**

- The checkbox has `aria-checked="true"`.
- The title `QA {RUN} Button` has the class `line-through`.
- The page sent 1 PATCH request. It answered 200. Its body is `{"done":true}`. Read the body
  with `read-request`.
- `read-summary` gives `TOTAL_0 + 3` and `DONE_0 + 1`.
- The row order did not change.

---

## TODO-007 — Mark a done to-do as not done

**Pre-condition:** TODO-006 is complete. `QA {RUN} Button` is done.

**Steps:**

1. Click the checkbox "Mark QA {RUN} Button as done".
2. Wait until the checkbox has `aria-checked="false"`.

**Assert:**

- The title `QA {RUN} Button` does not have the class `line-through`.
- `read-summary` gives `TOTAL_0 + 3` and `DONE_0`.

---

## TODO-008 — The data stays after a reload

**Pre-condition:** TODO-007 is complete.

**Steps:**

1. Click the checkbox "Mark QA {RUN} Enter as done".
2. Wait until the checkbox has `aria-checked="true"`.
3. Run `open-app`.

**Assert:**

- The rows `QA {RUN} Trim`, `QA {RUN} Enter` and `QA {RUN} Button` show in this order.
- "Mark QA {RUN} Enter as done" has `aria-checked="true"`, with a line through the title.
- "Mark QA {RUN} Button as done" and "Mark QA {RUN} Trim as done" have
  `aria-checked="false"`.
- `read-summary` gives `TOTAL_0 + 3` and `DONE_0 + 1`.

---

## TODO-009 — Delete a to-do

**Pre-condition:** TODO-008 is complete.

**Steps:**

1. Run `count-requests` step 1.
2. Click "Delete QA {RUN} Trim".
3. Run `agent-browser wait --fn "!document.body.innerText.includes('QA {RUN} Trim')"`.
4. Run `count-requests` step 2 with `DELETE`.
5. Run `open-app`.

**Assert:**

- After step 3, the row `QA {RUN} Trim` does not show. No confirmation dialog opened.
- The page sent 1 DELETE request. It answered 204.
- After step 5, the row `QA {RUN} Trim` still does not show.
- `read-summary` gives `TOTAL_0 + 2` and `DONE_0 + 1`.
- `api-find` with `QA {RUN} Trim` exits with code 1.

---

## TODO-010 — Add, toggle and delete with the keyboard only

**Pre-condition:** TODO-009 is complete.

**Steps:**

1. Run `agent-browser focus` on the input "New to-do title".
2. Run `agent-browser keyboard type "QA {RUN} Keyboard"`.
3. Press Enter.
4. Wait for the text `QA {RUN} Keyboard`.
5. Press Tab until the checkbox "Mark QA {RUN} Keyboard as done" has the focus. Check it with
   `agent-browser eval "document.activeElement.getAttribute('aria-label')"`.
6. Press Space.
7. Press Tab one time.
8. Press Enter.

**Assert:**

- After step 4, the input is empty and has the focus.
- After step 5, the first Tab after "Add" goes to the checkbox of the first row. The focus ring
  shows on the checkbox (take the screenshot of the case at this step).
- After step 6, the checkbox has `aria-checked="true"`.
- After step 7, the focus is on "Delete QA {RUN} Keyboard".
- After step 8, the row `QA {RUN} Keyboard` does not show.
- `read-summary` gives `TOTAL_0 + 2` and `DONE_0 + 1`.
