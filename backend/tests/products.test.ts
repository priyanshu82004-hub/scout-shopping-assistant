import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { loadEnv } from "../src/config/env";
import { cachedSearch } from "../src/services/products/cachedProvider";
import { normalizeItem, serpApiProvider } from "../src/services/products/serpapiProvider";
import { ProviderError, type ProductProvider } from "../src/services/products/types";
import { fakeUsers } from "./fakeUsers";

// Synthetic fixture in SerpApi's documented shape, used by tests only.
const item = {
  product_id: "1",
  title: "Test Laptop",
  product_link: "https://example.com/p/1",
  source: "Test Store",
  price: "₹64,990",
  extracted_price: 64990,
};

const respond = (body: unknown, status = 200) =>
  vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));

describe("normalizeItem", () => {
  it("keeps source values and leaves missing ones null", () => {
    expect(normalizeItem(item)).toMatchObject({
      price: 64990,
      currency: "INR",
      merchant: "Test Store",
      rating: null,
      reviewCount: null,
      imageUrl: null,
    });
  });

  it("keeps the second-hand condition", () => {
    expect(normalizeItem({ ...item, second_hand_condition: "used" })?.condition).toBe("used");
    expect(normalizeItem(item)?.condition).toBeNull();
  });

  it("does not assume a non-rupee price is INR", () => {
    expect(normalizeItem({ ...item, price: "$92.00" })).toMatchObject({ price: null, currency: null });
  });

  it("drops items without a safe link", () => {
    expect(normalizeItem({ ...item, product_link: "javascript:alert(1)" })).toBeNull();
  });
});

describe("serpApiProvider", () => {
  it("searches India with the price limit", async () => {
    const fetchFn = respond({ shopping_results: [item] });
    await serpApiProvider("k", fetchFn).search({ query: "laptop", maxPrice: 70000 });
    const url = new URL(String(fetchFn.mock.calls[0]?.[0]));
    expect(url.searchParams.get("gl")).toBe("in");
    expect(url.searchParams.get("max_price")).toBe("70000");
  });

  it("treats no results as an empty list", async () => {
    const fetchFn = respond({ error: "Google hasn't returned any results for this query." });
    expect(await serpApiProvider("k", fetchFn).search({ query: "zzz" })).toEqual([]);
  });

  it.each([
    [401, "auth"],
    [429, "quota"],
    [500, "unavailable"],
  ])("maps HTTP %i to %s", async (status, reason) => {
    const search = serpApiProvider("k", respond({}, status)).search({ query: "tv" });
    await expect(search).rejects.toMatchObject({ reason });
  });

  it("never leaks the key through network errors", async () => {
    const fetchFn = vi.fn<typeof fetch>(async (url) => {
      throw new Error(`failed: ${String(url)}`);
    });
    const error = await serpApiProvider("SECRET", fetchFn).search({ query: "tv" }).catch((e) => e);
    expect(String(error.stack)).not.toContain("SECRET");
  });
});

describe("cachedSearch", () => {
  it("reuses successful results and retries failures", async () => {
    const search = vi
      .fn<ProductProvider["search"]>()
      .mockRejectedValueOnce(new ProviderError("unavailable"))
      .mockResolvedValue([]);
    const cached = cachedSearch({ search });
    await expect(cached({ query: "tv" })).rejects.toThrow();
    await cached({ query: "tv" });
    await cached({ query: "TV" });
    expect(search).toHaveBeenCalledTimes(2);
  });
});

describe("GET /api/products", () => {
  const env = loadEnv({ NODE_ENV: "test", DATABASE_URL: "x", JWT_SECRET: "t".repeat(32) });

  async function client(products: ProductProvider | null) {
    const app = createApp(env, { pingDb: async () => {}, users: fakeUsers(), products });
    const agent = request.agent(app);
    await agent.post("/api/auth/signup").send({ email: "a@b.co", name: "A", password: "password123" });
    return { app, agent };
  }

  it("requires sign-in", async () => {
    const { app } = await client(null);
    expect((await request(app).get("/api/products?q=laptop")).status).toBe(401);
  });

  it("says when no provider is configured", async () => {
    const { agent } = await client(null);
    const res = await agent.get("/api/products?q=laptop");
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe("INTEGRATION_UNAVAILABLE");
  });

  it("returns normalised results with a fetch time", async () => {
    const { agent } = await client(serpApiProvider("k", respond({ shopping_results: [item] })));
    const res = await agent.get("/api/products?q=laptop&maxPrice=70000");
    expect(res.body.data.results[0].name).toBe("Test Laptop");
    expect(res.body.data.fetchedAt).toBeDefined();
  });

  it("rejects an inverted price range", async () => {
    const { agent } = await client(null);
    expect((await agent.get("/api/products?q=tv&minPrice=9&maxPrice=1")).status).toBe(400);
  });
});
