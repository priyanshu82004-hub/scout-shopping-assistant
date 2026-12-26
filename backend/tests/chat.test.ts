import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { loadEnv } from "../src/config/env";
import type { ConversationRepository, StoredChatMessage } from "../src/repositories/conversationRepository";
import { IntentError, type ShoppingAgent } from "../src/services/intent";
import { fakeUsers } from "./fakeUsers";

const env = loadEnv({ NODE_ENV: "test", DATABASE_URL: "postgresql://unused", JWT_SECRET: "t".repeat(32) });
const products = Array.from({ length: 12 }, (_, i) => ({
  externalId: String(i), source: "s", name: `Laptop ${i + 1}`, merchant: "Shop", price: 60000, currency: "INR" as const,
  rating: null, reviewCount: null, snippet: null, condition: null, imageUrl: null,
  productUrl: "https://example.com/" + "y".repeat(400),
}));
const searching: ShoppingAgent = async () => ({ reply: "Sure", action: "search", searchQuery: "laptop", minPrice: null, maxPrice: null });

async function setup(agent: ShoppingAgent) {
  const chats: { id: string; title: string; createdAt: Date; updatedAt: Date }[] = [];
  const saved: (StoredChatMessage & { chat: string })[] = [];
  const conversations: ConversationRepository = {
    create: async (_u, title) => {
      const chat = { id: `c${chats.length + 1}`, title, createdAt: new Date(), updatedAt: new Date() };
      chats.push(chat);
      return chat;
    },
    list: async () => chats,
    messages: async (_u, id) => (chats.some((c) => c.id === id) ? saved.filter((m) => m.chat === id) : null),
    append: async (_u, chat, role, content) => void saved.push({ chat, role, content, createdAt: new Date() }),
  };
  const search = vi.fn(async () => products);
  const app = createApp(env, { pingDb: async () => {}, users: fakeUsers(), conversations, agent, products: { search } });
  const client = request.agent(app);
  await client.post("/api/auth/signup").send({ email: "a@example.com", name: "A", password: "correct horse" });
  const send = (conversationId?: string) => client.post("/api/assistant/chat").send({ message: "laptop", conversationId });
  return { client, send, chats, search };
}

describe("chat", () => {
  it("restores products and visible text when a chat is reopened", async () => {
    const { client, send } = await setup(searching);
    await send();
    const res = await client.get("/api/assistant/conversations/c1");
    expect(res.body.data.products).toHaveLength(12);
    expect(res.body.data.messages[1].content).not.toContain("SCOUT_PRODUCTS");
    expect(res.body.data.messages[1].products).toHaveLength(12);
  });

  it("gives the model every listing on a follow-up", async () => {
    const agent = vi.fn(searching);
    const { send } = await setup(agent);
    await send();
    await send("c1");
    const previous = agent.mock.calls[1]![0][1]!.content;
    expect(previous).toContain("12. Laptop 12");
    expect(previous).not.toContain("https://");
    expect(previous.length).toBeLessThan(6000);
  });

  it("does not count history reads against the AI limit", async () => {
    const { client, send } = await setup(searching);
    await send();
    for (let i = 0; i < 20; i++) expect((await client.get("/api/assistant/conversations")).status).toBe(200);
    expect((await send("c1")).status).toBe(200);
  });

  it("saves nothing when the AI fails", async () => {
    const { send, chats } = await setup(async () => { throw new IntentError("unavailable"); });
    expect((await send()).status).toBe(502);
    expect(chats).toHaveLength(0);
  });

  it("shares the search cache with the search page", async () => {
    const { client, send, search } = await setup(searching);
    await send();
    await client.get("/api/products?q=laptop");
    expect(search).toHaveBeenCalledTimes(1);
  });
});

describe("new chat from the browser", () => {
  it("accepts conversationId: null", async () => {
    const { client, chats } = await setup(searching);
    const res = await client.post("/api/assistant/chat").send({ message: "Best phone with a great camera", conversationId: null });
    expect(res.status).toBe(200);
    expect(res.body.data.conversationId).toBe("c1");
    expect(chats).toHaveLength(1);
  });
});
