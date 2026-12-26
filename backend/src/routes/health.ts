import { Router } from "express";
import type { Env } from "../config/env";
import { ok } from "../utils/response";

export function healthRouter(env: Env, pingDb: () => Promise<void>) {
  const router = Router();

  router.get("/", async (_req, res) => {
    let database = true;
    try {
      await pingDb();
    } catch {
      database = false;
    }
    res.status(database ? 200 : 503).json(
      ok({
        database,
        // "configured" only means a key is present; it is not validated here.
        productProviderConfigured: Boolean(env.SERPAPI_API_KEY),
        aiProviderConfigured: Boolean(env.AI_API_KEY),
      }),
    );
  });

  return router;
}
