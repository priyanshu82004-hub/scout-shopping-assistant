import type { ErrorRequestHandler, RequestHandler } from "express";
import { fail } from "../utils/response";

export const notFound: RequestHandler = (_req, res) => {
  res.status(404).json(fail("NOT_FOUND", "Route not found"));
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);
  const status = typeof err?.status === "number" ? err.status : 500;
  if (status >= 500) console.error(err);
  const message = status >= 500 ? "Something went wrong" : "Invalid request";
  res.status(status).json(fail(status >= 500 ? "INTERNAL" : "BAD_REQUEST", message));
};
