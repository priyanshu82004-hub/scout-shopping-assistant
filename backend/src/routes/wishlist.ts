import { Router } from "express";
import { z } from "zod";
import type { Env } from "../config/env";
import { requireAuth } from "../middleware/auth";
import type { UserRepository } from "../repositories/userRepository";
import type { WishlistRepository } from "../repositories/wishlistRepository";
import type { ProductResult } from "../services/products/types";
import { fail, ok } from "../utils/response";

const bodySchema = z.object({ externalId: z.string().min(1).max(100) });

export function wishlistRouter(
  env: Env,
  users: UserRepository,
  wishlist: WishlistRepository,
  seen: Map<string, ProductResult>,
) {
  const router = Router();
  router.use(requireAuth(env, users));

  router.get("/", async (_req, res) => {
    res.json(ok({ items: await wishlist.list(res.locals.user.id) }));
  });

  // Only the id comes from the browser. Product data is what the server itself fetched,
  // so nobody can write made-up names, links or prices into the shared product table.
  router.post("/", async (req, res) => {
    const input = bodySchema.safeParse(req.body);
    if (!input.success) return void res.status(400).json(fail("VALIDATION", "Invalid product"));
    const item = seen.get(input.data.externalId);
    if (!item) return void res.status(404).json(fail("NOT_FOUND", "Search again, then save this product"));
    await wishlist.add(res.locals.user.id, item);
    res.status(201).json(ok({ saved: true }));
  });

  router.delete("/:id", async (req, res) => {
    await wishlist.remove(res.locals.user.id, String(req.params.id));
    res.json(ok({ removed: true }));
  });
  return router;
}
