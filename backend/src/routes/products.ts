import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import type { Env } from "../config/env";
import { requireAuth } from "../middleware/auth";
import type { UserRepository } from "../repositories/userRepository";
import type { cachedSearch } from "../services/products/cachedProvider";
import { ProviderError, type ProductResult } from "../services/products/types";
import { fail, ok } from "../utils/response";
import { productQuerySchema } from "../validators/products";

const PROBLEMS: Record<ProviderError["reason"], [number, string]> = {
  unavailable: [502, "The product source could not be reached"],
  bad_response: [502, "The product source returned unreadable data"],
  auth: [503, "The product source rejected the API key"],
  quota: [503, "The product search quota is used up"],
};

export function productsRouter(env: Env, users: UserRepository, search: ReturnType<typeof cachedSearch> | null,
  onResults: (items: ProductResult[]) => Promise<void>,
) {
  const router = Router();

  router.get(
    "/",
    requireAuth(env, users),
    rateLimit({
      windowMs: 60_000,
      limit: 10,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: fail("RATE_LIMITED", "Too many searches, try again shortly"),
    }),
    async (req, res) => {
      const input = productQuerySchema.safeParse(req.query);
      if (!input.success) {
        return void res.status(400).json(fail("VALIDATION", "Check q, minPrice and maxPrice"));
      }
      if (!search) {
        return void res
          .status(503)
          .json(fail("INTEGRATION_UNAVAILABLE", "Product search is not configured"));
      }
      const { q, minPrice, maxPrice } = input.data;
      try {
        const found = await search({ query: q, minPrice, maxPrice });
        const items = found.results;
        // Price history is secondary: a database problem must not break search.
        await onResults(items).catch(() => console.warn("Could not record prices"));
        res.json(ok(found));
      } catch (error) {
        if (!(error instanceof ProviderError)) throw error;
        console.warn(error.message);
        const [status, message] = PROBLEMS[error.reason];
        res.status(status).json(fail(`PROVIDER_${error.reason.toUpperCase()}`, message));
      }
    },
  );
  return router;
}
