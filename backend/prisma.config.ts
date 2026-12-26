import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Empty fallback lets `prisma generate` run without a database (e.g. image builds).
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
