import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"

// The jsdom environment gives import.meta.url a non-file scheme. Vitest runs from apps/app.
const css = readFileSync(resolve(process.cwd(), "src/assets/tailwind.css"), "utf8")
const main = readFileSync(resolve(process.cwd(), "src/main.ts"), "utf8")

function block(start: string): string {
  const from = css.indexOf(start)
  return css.slice(from, css.indexOf("}", from))
}

describe("tailwind.css", () => {
  it("imports tailwindcss first", () => {
    expect(css.trimStart().startsWith('@import "tailwindcss";')).toBe(true)
  })

  it("self-hosts the Geist fonts", () => {
    expect(css).toContain('@import "@fontsource-variable/geist";')
    expect(css).toContain('@import "@fontsource-variable/geist-mono";')
    expect(css).toMatch(/--font-sans:\s+"Geist Variable", "Geist", ui-sans-serif/)
    expect(css).toMatch(/--font-mono:\s+"Geist Mono Variable", "Geist Mono", ui-monospace/)
  })

  it("has no animation import and no dark theme", () => {
    expect(css).not.toContain("tw-animate-css")
    expect(css).not.toContain("@custom-variant dark")
    expect(css).not.toMatch(/\.dark\s*\{/)
  })

  it("has no status, sidebar, popover or overlay tokens", () => {
    expect(css).not.toMatch(/success|warning|info|sidebar|popover|overlay/)
  })

  it("maps the tokens that the vendored components use", () => {
    const names = [
      "background",
      "foreground",
      "card",
      "card-foreground",
      "primary",
      "primary-foreground",
      "secondary",
      "secondary-foreground",
      "muted",
      "muted-foreground",
      "accent",
      "accent-foreground",
      "destructive",
      "destructive-foreground",
      "border",
      "input",
      "ring",
      "link",
    ]
    for (const name of names) {
      expect(css).toContain(`--color-${name}: var(--${name});`)
    }
  })

  it("gives an enabled button the pointer cursor", () => {
    const rule = block('button:not(:disabled),\n  [role="button"]:not(:disabled) {')
    expect(rule).toContain("cursor: pointer;")
  })

  it("defines in :root every variable that the theme block reads", () => {
    const root = block(":root {")
    const used = [...block("@theme inline {").matchAll(/var\((--[\w-]+)\)/g)].map((m) => m[1])
    expect(used.length).toBeGreaterThan(0)
    for (const name of used) {
      expect(root).toContain(`${name}:`)
    }
  })
})

describe("main.ts", () => {
  it("imports the theme and no other stylesheet", () => {
    expect(main).toMatch(/import ["']\.\/assets\/tailwind\.css["']/)
    expect(main.match(/\.css["']/g)).toHaveLength(1)
  })
})
