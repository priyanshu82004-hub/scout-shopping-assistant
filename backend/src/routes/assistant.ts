import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import type { Env } from "../config/env";
import { requireAuth } from "../middleware/auth";
import type { UserRepository } from "../repositories/userRepository";
import type { ConversationRepository } from "../repositories/conversationRepository";
import { IntentError, type IntentParser, type Recommender, type ShoppingAgent, type ChatTurn } from "../services/intent";
import type { cachedSearch } from "../services/products/cachedProvider";
import type { ProductResult } from "../services/products/types";
import { fail, ok } from "../utils/response";

const MARKER = "\n\n<!--SCOUT_PRODUCTS:";

/** Separates the visible reply from the product list saved after it. */
function splitProducts(stored: string): { text: string; products: ProductResult[] | null } {
  const at = stored.lastIndexOf(MARKER);
  if (at < 0) return { text: stored, products: null };
  const raw = stored.slice(at + MARKER.length).replace(/-->\s*$/, "");
  let products: ProductResult[] | null = null;
  try { products = JSON.parse(raw) as ProductResult[]; } catch { /* Ignore malformed context. */ }
  return { text: stored.slice(0, at), products };
}

/** The model gets names, prices and sellers only. Long URLs would push listings past the size limit. */
function forModel(stored: string): string {
  const { text, products } = splitProducts(stored);
  if (!products) return text;
  const lines = products.slice(0, 20).map((p, i) =>
    `${i + 1}. ${p.name.slice(0, 120)} | ${p.price === null ? "price unavailable" : `INR ${p.price}`} | ${p.merchant ?? "seller unknown"}${p.condition ? ` | ${p.condition}` : ""}`);
  return `${text}\n\nSCOUT_PRODUCTS:\n${lines.join("\n")}`;
}

const bodySchema = z.object({ message: z.string().trim().min(3).max(500) });
const chatSchema = z.object({
  message: z.string().trim().min(1).max(3000),
  conversationId: z.string().min(1).max(100).nullish(), // the browser sends null for a new chat
});

const recommendSchema = z.object({
  need: z.string().trim().min(3).max(500),
  items: z.array(z.object({
    id: z.string().min(1).max(100),
    name: z.string().min(1).max(300),
    price: z.number().nonnegative().nullable(),
  })).min(1).max(20),
});

const PROBLEMS: Record<IntentError["reason"], [number, string]> = {
  unavailable: [502, "The AI service could not be reached"],
  bad_response: [502, "The AI reply was unreadable. Try rewording."],
  auth: [503, "The AI service rejected the request. Check AI_API_KEY."],
  quota: [503, "The AI quota is used up. Try again later."],
};

export function assistantRouter(
  env: Env,
  users: UserRepository,
  parse: IntentParser | null,
  recommend: Recommender | null,
  agent: ShoppingAgent | null = null,
  searchProducts: ReturnType<typeof cachedSearch> | null = null,
  onResults: (items: ProductResult[]) => Promise<void> = async () => {},
  conversations: ConversationRepository | null = null,
) {
  const router = Router();
  const limit = (max: number) => rateLimit({
    windowMs: 60_000,
    limit: max,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: fail("RATE_LIMITED", "Too many requests, try again shortly"),
  });
  // Reading history is cheap, so it has its own limit and does not use up the AI allowance.
  const auth = requireAuth(env, users);
  const readGuard = [auth, limit(60)];
  const aiGuard = [auth, limit(10)];
  router.get("/conversations", ...readGuard, async (req, res) => {
    if (!conversations) return void res.status(503).json(fail("INTEGRATION_UNAVAILABLE", "Chat history is not configured"));
    const user = res.locals.user as { id: string };
    res.json(ok({ conversations: await conversations.list(user.id) }));
  });

  router.get("/conversations/:id", ...readGuard, async (req, res) => {
    if (!conversations) return void res.status(503).json(fail("INTEGRATION_UNAVAILABLE", "Chat history is not configured"));
    const user = res.locals.user as { id: string };
    const messages = await conversations.messages(user.id, String(req.params.id), 100);
    if (!messages) return void res.status(404).json(fail("NOT_FOUND", "Conversation not found"));
    let latestProducts: ProductResult[] = [];
    const cleanMessages = messages.map((m) => {
      const { text, products } = m.role === "ASSISTANT" ? splitProducts(m.content) : { text: m.content, products: null };
      if (products) latestProducts = products;
      return { role: m.role.toLowerCase(), content: text, createdAt: m.createdAt, ...(products ? { products } : {}) };
    });
    res.json(ok({ messages: cleanMessages, products: latestProducts }));
  });

  router.post("/chat", ...aiGuard, async (req, res) => {
    const input = chatSchema.safeParse(req.body);
    if (!input.success) return void res.status(400).json(fail("VALIDATION", "Send a message between 1 and 3000 characters"));
    if (!agent) return void res.status(503).json(fail("INTEGRATION_UNAVAILABLE", "The conversational AI is not configured"));
    if (!conversations) return void res.status(503).json(fail("INTEGRATION_UNAVAILABLE", "Persistent chat history is not configured"));
    const user = res.locals.user as { id: string };
    try {
      const { conversationId, message } = input.data;
      const existing = conversationId ? await conversations.messages(user.id, conversationId, 15) : [];
      if (!existing) return void res.status(404).json(fail("NOT_FOUND", "Conversation not found"));
      const history: ChatTurn[] = [
        ...existing.map((m) => m.role === "USER"
          ? { role: "user" as const, content: m.content }
          : { role: "assistant" as const, content: forModel(m.content) }),
        { role: "user", content: message },
      ];
      const decision = await agent(history);
      let found: { results: ProductResult[] } | null = null;
      let reply = decision.reply;
      if (decision.action === "search" && decision.searchQuery && searchProducts) {
        try {
          const results = await searchProducts({
            query: decision.searchQuery,
            minPrice: decision.minPrice ?? undefined,
            maxPrice: decision.maxPrice ?? undefined,
          });
          found = results;
          await onResults(results.results).catch(() => console.warn("Could not record conversational search results"));
          if (results.results.length === 0) {
            reply += "\n\nI couldn't find matching listings in this search. We can broaden the search or adjust your budget.";
          } else {
            reply += `\n\nI found ${results.results.length} listing${results.results.length === 1 ? "" : "s"}. I've included them below.`;
          }
        } catch {
          reply += "\n\nI understood your request, but product search is temporarily unavailable. Please try again shortly.";
        }
      } else if (decision.action === "search" && !searchProducts) {
        reply += "\n\nProduct search is not configured yet, so I can't fetch live listings.";
      }
      const productContext = found?.results?.length
        ? MARKER + JSON.stringify(found.results.map((p) => ({
            externalId: p.externalId, name: p.name, merchant: p.merchant, price: p.price,
            currency: p.currency, condition: p.condition, snippet: p.snippet, productUrl: p.productUrl, imageUrl: p.imageUrl,
          }))) + "-->"
        : "";
      // Saved only after the AI has answered, so a failed request leaves no half-empty chat behind.
      const id = conversationId ?? (await conversations.create(user.id, message)).id;
      await conversations.append(user.id, id, "USER", message);
      await conversations.append(user.id, id, "ASSISTANT", reply + productContext);
      res.json(ok({
        conversationId: id,
        reply,
        action: decision.action,
        searchQuery: decision.searchQuery,
        minPrice: decision.minPrice,
        maxPrice: decision.maxPrice,
        products: found?.results ?? [],
      }));
    } catch (error) {
      if (!(error instanceof IntentError)) throw error;
      const [status, message] = PROBLEMS[error.reason];
      res.status(status).json(fail(`AI_${error.reason.toUpperCase()}`, message));
    }
  });

  router.post("/recommend", ...aiGuard, async (req, res) => {
    const input = recommendSchema.safeParse(req.body);
    if (!input.success) return void res.status(400).json(fail("VALIDATION", "Invalid request"));
    if (!recommend) {
      return void res.status(503).json(fail("INTEGRATION_UNAVAILABLE", "The AI assistant is not configured"));
    }
    try {
      res.json(ok(await recommend(input.data.need, input.data.items)));
    } catch (error) {
      if (!(error instanceof IntentError)) throw error;
      const [status, message] = PROBLEMS[error.reason];
      res.status(status).json(fail(`AI_${error.reason.toUpperCase()}`, message));
    }
  });
  router.post(
    "/",
    ...aiGuard,
    async (req, res) => {
      const input = bodySchema.safeParse(req.body);
      if (!input.success) {
        return void res.status(400).json(fail("VALIDATION", "Describe what you need in 3 to 500 characters"));
      }
      if (!parse) {
        return void res.status(503).json(fail("INTEGRATION_UNAVAILABLE", "The AI assistant is not configured"));
      }
      try {
        res.json(ok(await parse(input.data.message)));
      } catch (error) {
        if (!(error instanceof IntentError)) throw error;
        const [status, message] = PROBLEMS[error.reason];
        res.status(status).json(fail(`AI_${error.reason.toUpperCase()}`, message));
      }
    },
  );
  return router;
}
