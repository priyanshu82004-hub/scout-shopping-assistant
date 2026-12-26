import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import type { Env } from "../config/env";
import { authController } from "../controllers/authController";
import { requireAuth } from "../middleware/auth";
import type { UserRepository } from "../repositories/userRepository";
import { fail } from "../utils/response";

export function authRouter(env: Env, users: UserRepository) {
  const router = Router();
  const controller = authController(env, users);
  const auth = requireAuth(env, users);
  const credentialLimit = rateLimit({
    windowMs: 15 * 60_000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: fail("RATE_LIMITED", "Too many attempts, try again later"),
  });

  router.post("/signup", credentialLimit, controller.signup);
  router.post("/signin", credentialLimit, controller.signin);
  router.get("/me", auth, controller.me);
  router.post("/logout", auth, controller.logout);
  return router;
}
