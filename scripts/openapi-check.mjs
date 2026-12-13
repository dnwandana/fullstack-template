// Checks that apps/api/openapi.json and apps/app/src/api/schema.d.ts match the API code.
// It compares with the working tree, so a correct change that is not yet saved elsewhere passes.
// Usage: pnpm openapi:check. Exit 0: no difference. Exit 1: a difference or an error.
import { execFileSync } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const targets = [
  { file: "apps/api/openapi.json", temp: "openapi.json" },
  { file: "apps/app/src/api/schema.d.ts", temp: "schema.d.ts" },
]

function pnpm(args) {
  execFileSync("pnpm", args, { cwd: root, stdio: "inherit", shell: process.platform === "win32" })
}

function read(path) {
  return existsSync(path) ? readFileSync(path) : null
}

// Read the working-tree files first. A later step cannot change what the check compares.
const current = targets.map((target) => read(join(root, target.file)))
const tempDir = mkdtempSync(join(tmpdir(), "openapi-check-"))
let exitCode = 0

try {
  pnpm(["--filter", "@fullstack/api", "build"])
  const entry = pathToFileURL(join(root, "apps/api/dist/openapi.js")).href
  const { buildOpenApiDocument, serializeDocument } = await import(entry)
  writeFileSync(join(tempDir, "openapi.json"), serializeDocument(await buildOpenApiDocument()))

  // Same tool and options as the app script `api:types`. Change both together.
  pnpm([
    "--filter", "@fullstack/app", "exec", "openapi-typescript",
    join(tempDir, "openapi.json"), "-o", join(tempDir, "schema.d.ts"),
  ])

  const differing = targets.filter((target, index) => {
    const fresh = read(join(tempDir, target.temp))
    return current[index] === null || fresh === null || !current[index].equals(fresh)
  })

  if (differing.length > 0) {
    console.error("openapi:check: these files do not match the API code:")
    for (const target of differing) console.error(`  ${target.file}`)
    console.error("Run `pnpm openapi` to generate them again.")
    exitCode = 1
  } else {
    console.log("openapi:check: the OpenAPI document and the UI types match the API code.")
  }
} catch (error) {
  console.error("openapi:check: the check could not run.", error)
  exitCode = 1
} finally {
  rmSync(tempDir, { recursive: true, force: true })
}

// The Nest preview app can keep handles open. Exit with the result.
process.exit(exitCode)
