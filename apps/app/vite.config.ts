import { fileURLToPath, URL } from "node:url"

import { defineConfig } from "vite"
import vue from "@vitejs/plugin-vue"
import tailwindcss from "@tailwindcss/vite"

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue(), tailwindcss()],
  resolve: {
    alias: {
      // The vendored shadcn-vue components import "@/lib/utils".
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    // Must match CORS_ALLOWED_ORIGINS in apps/api/.env.example.
    port: 8080,
  },
})
