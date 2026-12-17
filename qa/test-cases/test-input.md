# Input Tests

## File Setup

Run `open-app`. Run `read-summary` and assign the values to `TOTAL_0` and `DONE_0`.

The API checks the title. The page has no copy of the title rule. It shows the API message.

---

## INPUT-001 — The input stops at 255 characters

**Pre-condition:** File Setup is complete.

**Steps:**

1. Run `agent-browser get attr <input "New to-do title"> maxlength`.
2. Make `LONG_255`: the text `QA {RUN} Long ` followed by the letter `x` until the text has 255
   characters.
3. Focus the input "New to-do title". Run `agent-browser keyboard type "<LONG_255>xyz"`.
4. Run `agent-browser get value` on the input. Count the characters.
5. Click "Add".
6. Wait for the text `QA {RUN} Long`.

**Assert:**

- The `maxlength` attribute is `255`.
- After step 4, the value has 255 characters. It is equal to `LONG_255`. The browser dropped
  `xyz`.
- After step 6, the first row holds `LONG_255`. No element with `role="alert"` shows.
- The row wraps inside the card. The page has no horizontal scroll:
  `agent-browser eval "document.documentElement.scrollWidth <= document.documentElement.clientWidth"`
  prints `true`.
- The button "Delete <LONG_255>" is inside the card. Its right edge is not to the right of the
  right edge of the card.

---

## INPUT-002 — A control character shows the API message

**Pre-condition:** INPUT-001 is complete.

**Steps:**

1. Run `count-requests` step 1.
2. Put a title with the BEL character (U+0007) into the input. A keyboard cannot type it, so set
   the value and send an `input` event:

   ```bash
   agent-browser eval --stdin <<'EOF'
   (() => {
     const input = document.querySelector('input[aria-label="New to-do title"]')
     input.value = "QA {RUN} Bell\u0007"
     input.dispatchEvent(new Event("input", { bubbles: true }))
     return input.value.length
   })()
   EOF
   ```

3. Click "Add".
4. Run `agent-browser wait '[role="alert"]'`.
5. Run `count-requests` step 2 with `POST`.

**Assert:**

- The page sent 1 POST request. It answered 400.
- The alert text starts with `title: Title must not contain control characters`. Then it shows
  `(request id: <uuid>)`. The id is equal to the `X-Request-Id` header of the 400 response. Read
  the header with `read-request`.
- The input has `aria-invalid="true"` and `aria-describedby="todo-error"`. The alert has the id
  `todo-error`.
- The input still holds the draft. The page did not clear it.
- No row `QA {RUN} Bell` shows. `read-summary` gives `TOTAL_0 + 1` and `DONE_0`.

---

## INPUT-003 — An edit removes the invalid mark, and a good add removes the error

**Pre-condition:** INPUT-002 is complete. The alert shows.

**Steps:**

1. Click at the end of the input "New to-do title". Press Backspace one time.
2. Run `agent-browser get attr <input> aria-invalid`.
3. Fill the input with `QA {RUN} Valid`.
4. Click "Add".
5. Wait for the text `QA {RUN} Valid`.

**Assert:**

- After step 2, the input has no `aria-invalid` attribute.
- After step 2, the alert still shows. Only the next request clears it.
- After step 5, no element with `role="alert"` shows. The input has no `aria-describedby`.
- The first row is `QA {RUN} Valid`. `read-summary` gives `TOTAL_0 + 2` and `DONE_0`.

---

## INPUT-004 — HTML in a title shows as text

**Pre-condition:** INPUT-003 is complete.

**Steps:**

1. Fill the input "New to-do title" with
   `QA {RUN} <img src=x onerror="alert('xss')"><b>bold</b>`.
2. Click "Add".
3. Wait for the text `QA {RUN} <img`.
4. Run `agent-browser dialog status`.

**Assert:**

- The first row shows the exact text of step 1, with the angle brackets.
- The list has no `img` and no `b` element:
  `agent-browser eval "document.querySelectorAll('main ul img, main ul b').length"` prints `0`.
- No dialog opened. `dialog status` reports no open dialog.

---

## INPUT-005 — Unicode text keeps its form

**Pre-condition:** INPUT-004 is complete.

**Steps:**

1. Fill the input "New to-do title" with `QA {RUN} Ünïcödé 日本語 ✅ 🚀 مرحبا`.
2. Click "Add".
3. Wait for the text `QA {RUN} Ünïcödé`.
4. Run `open-app`.

**Assert:**

- After step 4, the row shows the exact text of step 1.
- `api-find` with the exact text of step 1 exits with code 0.
- The checkbox name is "Mark QA {RUN} Ünïcödé 日本語 ✅ 🚀 مرحبا as done".

---

## INPUT-006 — Enter that ends an IME composition does not submit

**Pre-condition:** INPUT-005 is complete.

**Steps:**

1. Fill the input "New to-do title" with `QA {RUN} IME`.
2. Run `count-requests` step 1.
3. Send an Enter key event that ends a composition:

   ```bash
   agent-browser eval --stdin <<'EOF'
   (() => {
     const input = document.querySelector('input[aria-label="New to-do title"]')
     input.dispatchEvent(
       new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true }),
     )
     return "sent"
   })()
   EOF
   ```

4. Run `count-requests` step 2 with `POST`.
5. Press Enter.
6. Wait for the text `QA {RUN} IME`.

**Assert:**

- After step 4, the page sent 0 POST requests. The input still holds `QA {RUN} IME`.
- After step 6, the first row is `QA {RUN} IME`. The input is empty.

---

## INPUT-007 — Two quick submits make one to-do

**Pre-condition:** INPUT-006 is complete.

**Steps:**

1. Fill the input "New to-do title" with `QA {RUN} Double`.
2. Run `count-requests` step 1.
3. Send two Enter key events in the same task:

   ```bash
   agent-browser eval --stdin <<'EOF'
   (() => {
     const input = document.querySelector('input[aria-label="New to-do title"]')
     for (let i = 0; i < 2; i++) {
       input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
     }
     return "sent"
   })()
   EOF
   ```

4. Wait for the text `QA {RUN} Double`.
5. Run `count-requests` step 2 with `POST`.
6. Run `open-app`.

**Assert:**

- The page sent 1 POST request.
- After step 4 and after step 6, exactly one row `QA {RUN} Double` shows.
- `read-summary` gives `TOTAL_0 + 6` and `DONE_0`.
