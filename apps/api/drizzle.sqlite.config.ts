import { defineConfig } from 'drizzle-kit';

// drizzle-kit generate needs no database. src/migrate.ts applies the SQL files.
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/db/schema.sqlite.ts',
  out: './drizzle-sqlite',
});
