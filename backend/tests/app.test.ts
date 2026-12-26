import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { loadEnv } from "../src/config/env";
import { fakeUsers } from "./fakeUsers";

const env = loadEnv({ NODE_ENV: "test", DATABASE_URL: "postgresql://unused", SERPAPI_API_KEY: "", JWT_SECRET: "t".repeat(32) });
const healthy = createApp(env, { pingDb: async () => {}, users: fakeUsers() });

describe("health", () => {
  it("reports database up and providers unconfigured", async () => {
    const res = await request(healthy).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      database: true,
      productProviderConfigured: false,
      aiProviderConfigured: false,
    });
  });

  it("returns 503 when the database is down", async () => {
    const app = createApp(env, {
      users: fakeUsers(),
      pingDb: async () => {
        throw new Error("down");
      },
    });
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(503);
    expect(res.body.data.database).toBe(false);
  });
});

describe("errors", () => {
  it("uses the standard shape for unknown routes", async () => {
    const res = await request(healthy).get("/nope");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });

  it("rejects malformed JSON without leaking details", async () => {
    const res = await request(healthy).post("/api/health").type("json").send("{bad");
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe("Invalid request");
  });
});

describe("env", () => {
  it("names missing variables", () => {
    expect(() => loadEnv({})).toThrow("DATABASE_URL");
  });
});
