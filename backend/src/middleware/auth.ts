import type { RequestHandler } from "express";
import type { Env } from "../config/env";
import type { UserRepository } from "../repositories/userRepository";
import { verifyToken } from "../services/token";
import { fail } from "../utils/response";

export const SESSION_COOKIE = "session";

/** Rejects requests without a valid session and sets res.locals.user. */
export function requireAuth(env: Env, users: UserRepository): RequestHandler {
  return async (req, res, next) => {
    const token: unknown = req.cookies?.[SESSION_COOKIE];
    const session = typeof token === "string" ? verifyToken(token, env.JWT_SECRET) : null;
    const user = session ? await users.findById(session.userId) : null;
    if (!session || !user || user.tokenVersion !== session.tokenVersion) {
      res.status(401).json(fail("UNAUTHENTICATED", "Please sign in"));
      return;
    }
    res.locals.user = user;
    next();
  };
}
