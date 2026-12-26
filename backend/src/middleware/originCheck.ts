import type { RequestHandler } from "express";
import { fail } from "../utils/response";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** CSRF defence alongside SameSite cookies: browsers send Origin on cross-origin writes. */
export function originCheck(allowed: string): RequestHandler {
  const allowedOrigin = new URL(allowed).origin;
  return (req, res, next) => {
    const origin = req.get("origin");
    if (!SAFE_METHODS.has(req.method) && origin && origin !== allowedOrigin) {
      res.status(403).json(fail("FORBIDDEN_ORIGIN", "Request origin not allowed"));
      return;
    }
    next();
  };
}
