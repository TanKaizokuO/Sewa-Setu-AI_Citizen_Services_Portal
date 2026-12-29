import { existsSync } from "node:fs";
import { defineConfig } from "drizzle-kit";

// .env is optional: `generate` needs no database, and hosts set the variables directly
if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL! },
});
