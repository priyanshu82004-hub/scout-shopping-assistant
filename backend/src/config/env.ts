import { z } from "zod";

// Empty strings (e.g. unset variables passed through Docker Compose) count as unset.
const optionalString = z.preprocess((v) => (v === "" ? undefined : v), z.string().optional());

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1),
  CORS_ORIGIN: z.url().default("http://localhost:3000"),
  JWT_SECRET: z.string().min(32),
  // Defaults to true in production. Set "false" only for plain-HTTP local runs.
  COOKIE_SECURE: z.preprocess((v) => (v === "" ? undefined : v), z.enum(["true", "false"]).optional()),
  SERPAPI_API_KEY: optionalString,
  AI_API_KEY: optionalString,
});

export type Env = Omit<z.infer<typeof schema>, "COOKIE_SECURE"> & { COOKIE_SECURE: boolean };

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    // Report variable names only, never values.
    const names = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid environment variables: ${names}`);
  }
  const { COOKIE_SECURE, ...env } = parsed.data;
  return {
    ...env,
    COOKIE_SECURE: COOKIE_SECURE ? COOKIE_SECURE === "true" : env.NODE_ENV === "production",
  };
}
