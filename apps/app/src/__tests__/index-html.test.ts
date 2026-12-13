import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"

// Vitest runs from apps/app, so the path resolves from the working directory.
const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8")

describe("index.html", () => {
  it("declares English", () => {
    expect(html).toContain('<html lang="en">')
  })

  it("uses the title Todos", () => {
    expect(html).toContain("<title>Todos</title>")
  })

  it("links the favicon", () => {
    expect(html).toContain('<link rel="icon" href="/favicon.ico">')
  })

  it("has one script, the module entry point", () => {
    expect(html.match(/<script/g)).toHaveLength(1)
    expect(html).toContain('<script type="module" src="/src/main.ts"></script>')
  })
})
