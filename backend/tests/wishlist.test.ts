import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { loadEnv } from "../src/config/env";
import type { WishlistRepository } from "../src/repositories/wishlistRepository";
import type { ProductResult } from "../src/services/products/types";
import { fakeUsers } from "./fakeUsers";

const env = loadEnv({ NODE_ENV: "test", DATABASE_URL: "postgresql://unused", JWT_SECRET: "t".repeat(32) });
const item: ProductResult = {
  externalId: "1", source: "s", name: "Laptop", merchant: "Shop", price: 50000, currency: "INR",
  rating: null, reviewCount: null, imageUrl: null, productUrl: "https://example.com/a", snippet: null, condition: null,
};

describe("wishlist", () => {
  it("requires sign-in and only saves products the server has seen", async () => {
    const added: ProductResult[] = [];
    const wishlist: WishlistRepository = {
      list: async () => [], add: async (_u, p) => void added.push(p), remove: async () => {}, recordPrices: async () => {},
    };
    const app = createApp(env, {
      pingDb: async () => {}, users: fakeUsers(), wishlist, products: { search: async () => [item] },
    });
    expect((await request(app).get("/api/wishlist")).status).toBe(401);
    const agent = request.agent(app);
    await agent.post("/api/auth/signup").send({ email: "a@example.com", name: "A", password: "correct horse" });
    expect((await agent.post("/api/wishlist").send({ externalId: "1" })).status).toBe(404);
    await agent.get("/api/products?q=laptop");
    expect((await agent.post("/api/wishlist").send({ externalId: "1", price: 1 })).status).toBe(201);
    expect(added).toEqual([item]);
  });
});
