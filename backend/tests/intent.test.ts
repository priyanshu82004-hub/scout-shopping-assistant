import { describe, expect, it } from "vitest";
import { geminiIntent, geminiRecommender, geminiShoppingAgent } from "../src/services/intent";

const reply = (text: string, status = 200): typeof fetch => async () =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status });

describe("geminiIntent", () => {
  it("reads the search and price limit", async () => {
    const parse = geminiIntent("k", reply('{"query":"gaming laptop","minPrice":null,"maxPrice":70000}'));
    expect(await parse("gaming laptop under 70k")).toEqual({ query: "gaming laptop", minPrice: null, maxPrice: 70000 });
  });

  it("rejects unreadable replies and reports quota", async () => {
    await expect(geminiIntent("k", reply("sure!"))("laptop")).rejects.toMatchObject({ reason: "bad_response" });
    await expect(geminiIntent("k", reply("", 429))("laptop")).rejects.toMatchObject({ reason: "quota" });
  });
});

describe("geminiRecommender", () => {
  it("drops listings the model invented or repeated", async () => {
    const run = geminiRecommender("k", reply('{"picks":[{"id":"x","reason":"a"},{"id":"1","reason":"b"},{"id":"1","reason":"c"}]}'));
    expect(await run("coding", [{ id: "1", name: "Laptop", price: 50000 }])).toEqual({ picks: [{ id: "1", reason: "b" }] });
  });
});


describe("geminiShoppingAgent", () => {
  it("asks a clarifying question without searching when the request is vague", async () => {
    const run = geminiShoppingAgent("k", reply(JSON.stringify({
      reply: "What kind of product are you looking for?",
      action: "none", searchQuery: null, minPrice: null, maxPrice: null,
    })));
    expect(await run([{ role: "user", content: "Help me buy something" }])).toMatchObject({
      action: "none", searchQuery: null,
    });
  });

  it("turns a contextual follow-up into a product search", async () => {
    let sent: unknown;
    const fetchFn: typeof fetch = async (_url, init) => {
      sent = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({
        reply: "I’ll look for 16 GB RAM options within your updated budget.",
        action: "search", searchQuery: "laptop 16GB RAM", minPrice: null, maxPrice: 80000,
      }) }] } }] }));
    };
    const run = geminiShoppingAgent("k", fetchFn);
    const result = await run([
      { role: "user", content: "Find a laptop for programming under 70k" },
      { role: "assistant", content: "Do you have a RAM preference?" },
      { role: "user", content: "At least 16 GB, budget can stretch to 80k" },
    ]);
    expect(result).toMatchObject({ action: "search", searchQuery: "laptop 16GB RAM", maxPrice: 80000 });
    expect(JSON.stringify(sent)).toContain("budget can stretch to 80k");
  });
});
