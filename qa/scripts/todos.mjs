/**
 * Calls the to-do API for the QA suite. The suite never connects to the database.
 *
 * Usage: node qa/scripts/todos.mjs <command> [argument]
 *   check            Checks that the API answers and that the list has room for the run.
 *                    On the pnpm dev stack, it also checks the API base URL of the app and CORS.
 *   create <title>   Creates a to-do. Prints its id.
 *   delete <id>      Deletes a to-do. Prints the HTTP status.
 *   find <title>     Prints the id of the newest to-do with this exact title.
 *   cleanup <RUN>    Deletes every to-do whose title contains "QA <RUN>".
 *
 * API_URL sets the API origin. The default is http://localhost:3000.
 * APP_URL sets the app origin. The default is http://localhost:8080.
 */
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { parseArgs } from "node:util"

const API_URL = (process.env.API_URL ?? "http://localhost:3000").replace(/\/$/, "")
const APP_URL = (process.env.APP_URL ?? "http://localhost:8080").replace(/\/$/, "")
// An API_URL with no path means that the page calls the API directly: the pnpm dev stack.
// The local compose stack uses /api, and the app image holds its own API base URL.
const DEV_STACK = new URL(API_URL).pathname === "/"
const APP_DIR = fileURLToPath(new URL("../../apps/app/", import.meta.url))
// Vite loads these files in this order in dev mode. A value in a later file wins.
const VITE_ENV_FILES = [".env", ".env.local", ".env.development", ".env.development.local"]
// GET /v1/todos returns at most 100 rows. The run adds about 25 rows, and every row must show.
const MAX_ROWS_BEFORE_RUN = 70

async function request(method, path, body, headers = {}) {
  let response
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: body === undefined ? headers : { ...headers, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (cause) {
    throw new Error(
      `Cannot reach the API at ${API_URL}. Start "pnpm dev" or the local compose stack. (${cause.message})`,
    )
  }
  const text = await response.text()
  return {
    status: response.status,
    headers: response.headers,
    body: text === "" ? undefined : JSON.parse(text),
  }
}

/** Returns the VITE_API_BASE_URL that pnpm dev gives the page, and the file that sets it. */
function viteApiBaseUrl() {
  let found
  for (const name of VITE_ENV_FILES) {
    let text
    try {
      text = readFileSync(`${APP_DIR}${name}`, "utf8")
    } catch {
      continue
    }
    for (const match of text.matchAll(/^\s*VITE_API_BASE_URL\s*=\s*(.*)$/gm)) {
      found = { value: match[1].trim().replace(/^(["'])(.*)\1$/, "$2"), source: `apps/app/${name}` }
    }
  }
  return found
}

/** Throws when the page of the pnpm dev stack cannot call the API at API_URL. */
async function checkDevStack() {
  const restart = "Then restart pnpm dev. Vite and the API read their env files only at start."
  const base = viteApiBaseUrl()
  if (!base) {
    throw new Error(
      `apps/app/.env does not set VITE_API_BASE_URL. Copy apps/app/.env.example to apps/app/.env. ${restart}`,
    )
  }
  if (base.value.replace(/\/$/, "") !== API_URL) {
    throw new Error(
      `${base.source} sets VITE_API_BASE_URL=${base.value}, but the API is at ${API_URL}. ` +
        `Set VITE_API_BASE_URL=${API_URL}. Only the local compose stack uses /api. ${restart}`,
    )
  }
  const { headers } = await request("GET", "/v1/todos", undefined, { Origin: APP_URL })
  if (headers.get("access-control-allow-origin") !== APP_URL) {
    throw new Error(
      `The API refuses requests from ${APP_URL} (CORS). Add ${APP_URL} to CORS_ALLOWED_ORIGINS in apps/api/.env. ${restart}`,
    )
  }
}

async function list() {
  const { status, body } = await request("GET", "/v1/todos")
  if (status !== 200) throw new Error(`GET /v1/todos answered ${status}: ${JSON.stringify(body)}`)
  return body.items
}

const commands = {
  async check() {
    const items = await list()
    if (items.length > MAX_ROWS_BEFORE_RUN) {
      throw new Error(
        `The list has ${items.length} to-dos. The run needs ${MAX_ROWS_BEFORE_RUN} or fewer. ` +
          "Delete old to-dos, or run cleanup for an old run ID.",
      )
    }
    if (DEV_STACK) await checkDevStack()
    const stack = DEV_STACK ? ` The app at ${APP_URL} can call it.` : ""
    console.log(`API OK at ${API_URL}. The list has ${items.length} to-dos.${stack}`)
  },

  async create(title) {
    const { status, body } = await request("POST", "/v1/todos", { title })
    if (status !== 201) throw new Error(`POST /v1/todos answered ${status}: ${JSON.stringify(body)}`)
    console.log(body.id)
  },

  async delete(id) {
    const { status } = await request("DELETE", `/v1/todos/${encodeURIComponent(id)}`)
    console.log(status)
  },

  async find(title) {
    const match = (await list()).find((item) => item.title === title)
    if (!match) throw new Error(`No to-do has the title "${title}".`)
    console.log(match.id)
  },

  async cleanup(run) {
    if (!/^\d{8}-\d{4}$/.test(run)) throw new Error("The run ID must have the form YYYYMMDD-HHmm.")
    const marker = `QA ${run}`
    let deleted = 0
    // One pass sees only the newest 100 rows, so repeat until no row of the run is left.
    for (;;) {
      const rows = (await list()).filter((item) => item.title.includes(marker))
      if (rows.length === 0) break
      for (const row of rows) {
        const { status } = await request("DELETE", `/v1/todos/${row.id}`)
        if (status !== 204 && status !== 404) throw new Error(`DELETE ${row.id} answered ${status}.`)
        deleted += 1
      }
    }
    console.log(`Deleted ${deleted} to-dos of run ${run}.`)
  },
}

const { positionals } = parseArgs({ allowPositionals: true, options: {} })
const [name, argument] = positionals
const command = commands[name]
const needsArgument = name !== "check"

if (!command || (needsArgument && argument === undefined)) {
  console.error("Usage: node qa/scripts/todos.mjs check | create <title> | delete <id> | find <title> | cleanup <RUN>")
  process.exitCode = 1
} else {
  try {
    await command(argument)
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
