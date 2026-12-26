import { z } from "zod";

const price = z.coerce.number().int().positive().max(100_000_000).optional();

export const productQuerySchema = z
  .object({ q: z.string().trim().min(2).max(120), minPrice: price, maxPrice: price })
  .refine((v) => !v.minPrice || !v.maxPrice || v.minPrice <= v.maxPrice, {
    path: ["minPrice"],
  });
