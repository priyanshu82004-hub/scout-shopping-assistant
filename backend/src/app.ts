import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import type { Env } from "./config/env";
import { errorHandler, notFound } from "./middleware/errorHandler";
import { originCheck } from "./middleware/originCheck";
import type { UserRepository } from "./repositories/userRepository";
import type { ConversationRepository } from "./repositories/conversationRepository";
import { assistantRouter } from "./routes/assistant";
import type { IntentParser, Recommender, ShoppingAgent } from "./services/intent";
import type { WishlistRepository } from "./repositories/wishlistRepository";
import { wishlistRouter } from "./routes/wishlist";
import type { ProductResult } from "./services/products/types";
import { authRouter } from "./routes/auth";
import { productsRouter } from "./routes/products";
import type { ProductProvider } from "./services/products/types";
import { healthRouter } from "./routes/health";
import { cachedSearch } from "./services/products/cachedProvider";
import { fail } from "./utils/response";

export function createApp(env: Env, deps: { pingDb: () => Promise<void>; users: UserRepository; products?: ProductProvider | null; intent?: IntentParser | null; recommend?: Recommender | null; agent?: ShoppingAgent | null; conversations?: ConversationRepository | null; wishlist?: WishlistRepository }) {
  const app = express();
  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));
  app.use(express.json({ limit: "32kb" }));
  app.use(
    rateLimit({
      windowMs: 60_000,
      limit: 100,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: fail("RATE_LIMITED", "Too many requests"),
    }),
  );
  app.use(cookieParser());
  app.use(originCheck(env.CORS_ORIGIN));
  app.use("/api/auth", authRouter(env, deps.users));
  // Products this server has fetched, so they can be saved by id.
  const seen = new Map<string, ProductResult>();
  const onResults = async (items: ProductResult[]) => {
    for (const item of items) seen.set(item.externalId, item);
    while (seen.size > 2000) seen.delete(seen.keys().next().value!);
    await deps.wishlist?.recordPrices(items);
  };
  // One cache for both routes, so the same search is not billed twice.
  const search = deps.products ? cachedSearch(deps.products) : null;
  app.use("/api/products", productsRouter(env, deps.users, search, onResults));
  if (deps.wishlist) app.use("/api/wishlist", wishlistRouter(env, deps.users, deps.wishlist, seen));
  app.use("/api/assistant", assistantRouter(env, deps.users, deps.intent ?? null, deps.recommend ?? null, deps.agent ?? null, search, onResults, deps.conversations ?? null));
  app.use("/api/health", healthRouter(env, deps.pingDb));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
