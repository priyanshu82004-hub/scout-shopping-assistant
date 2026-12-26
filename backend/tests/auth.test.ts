import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { loadEnv } from "../src/config/env";
import { signToken } from "../src/services/token";
import { fakeUsers } from "./fakeUsers";

const env = loadEnv({ NODE_ENV: "test", DATABASE_URL: "postgresql://unused", JWT_SECRET: "t".repeat(32) });
const account = { email: "Asha@Example.com ", name: "Asha", password: "correct horse" };
const credentials = { email: "asha@example.com", password: account.password };

let app: ReturnType<typeof createApp>;
beforeEach(() => {
  app = createApp(env, { pingDb: async () => {}, users: fakeUsers() });
});

const signup = () => request(app).post("/api/auth/signup").send(account);
const cookieFrom = (res: request.Response) => res.headers["set-cookie"]?.[0] ?? "";

describe("signup", () => {
  it("normalises email, sets a protected cookie and hides the hash", async () => {
    const res = await signup();
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ id: "u1", email: "asha@example.com", name: "Asha" });
    expect(cookieFrom(res)).toMatch(/HttpOnly/);
    expect(cookieFrom(res)).toMatch(/SameSite=Lax/);
  });

  it("rejects a duplicate email", async () => {
    await signup();
    expect((await signup()).status).toBe(409);
  });

  it("rejects a short password without echoing it", async () => {
    const res = await request(app).post("/api/auth/signup").send({ ...account, password: "short1" });
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toContain("short1");
  });

  it("rejects a missing body", async () => {
    expect((await request(app).post("/api/auth/signup")).status).toBe(400);
  });
});

describe("signin", () => {
  it("accepts the right password", async () => {
    await signup();
    const res = await request(app).post("/api/auth/signin").send(credentials);
    expect(res.status).toBe(200);
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    await signup();
    const wrong = await request(app).post("/api/auth/signin").send({ ...credentials, password: "nope" });
    const unknown = await request(app).post("/api/auth/signin").send({ ...credentials, email: "x@y.com" });
    expect(wrong.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
  });

  it("rate limits repeated attempts", async () => {
    let status = 0;
    for (let i = 0; i < 11; i++) status = (await request(app).post("/api/auth/signin").send({})).status;
    expect(status).toBe(429);
  });
});

describe("sessions", () => {
  it("returns the current user, and logout revokes the old cookie", async () => {
    const cookie = cookieFrom(await signup());
    expect((await request(app).get("/api/auth/me").set("Cookie", cookie)).status).toBe(200);
    expect((await request(app).post("/api/auth/logout").set("Cookie", cookie)).status).toBe(200);
    expect((await request(app).get("/api/auth/me").set("Cookie", cookie)).status).toBe(401);
  });

  it("rejects a missing or forged token", async () => {
    await signup();
    const forged = signToken({ userId: "u1", tokenVersion: 0 }, "x".repeat(32));
    expect((await request(app).get("/api/auth/me")).status).toBe(401);
    expect((await request(app).get("/api/auth/me").set("Cookie", `session=${forged}`)).status).toBe(401);
  });

  it("blocks writes from another origin", async () => {
    const res = await signup().set("Origin", "https://evil.example");
    expect(res.status).toBe(403);
  });
});
