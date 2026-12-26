import { z } from "zod";
import { ProviderError, type ProductProvider, type ProductResult } from "./types";

const httpsUrl = z.url({ protocol: /^https$/ });

// Optional fields fall back to undefined so one odd value does not discard the item.
const itemSchema = z.object({
  product_id: z.string().min(1),
  title: z.string().min(1),
  product_link: httpsUrl,
  source: z.string().optional().catch(undefined),
  price: z.string().optional().catch(undefined),
  extracted_price: z.number().positive().optional().catch(undefined),
  rating: z.number().min(0).max(5).optional().catch(undefined),
  reviews: z.number().int().nonnegative().optional().catch(undefined),
  thumbnail: httpsUrl.optional().catch(undefined),
  snippet: z.string().optional().catch(undefined),
  second_hand_condition: z.string().optional().catch(undefined),
});

const responseSchema = z.object({
  error: z.string().optional(),
  shopping_results: z.array(z.unknown()).optional(),
});

export function normalizeItem(raw: unknown): ProductResult | null {
  const parsed = itemSchema.safeParse(raw);
  if (!parsed.success) return null;
  const item = parsed.data;
  // The API gives no currency code, so only trust prices explicitly shown in rupees.
  const isRupees = Boolean(item.price?.includes("₹")) && item.extracted_price !== undefined;
  return {
    externalId: item.product_id,
    source: "Google Shopping via SerpApi",
    name: item.title,
    merchant: item.source ?? null,
    price: isRupees ? (item.extracted_price ?? null) : null,
    currency: isRupees ? "INR" : null,
    rating: item.rating ?? null,
    reviewCount: item.reviews ?? null,
    imageUrl: item.thumbnail ?? null,
    productUrl: item.product_link,
    snippet: item.snippet ?? null,
    condition: item.second_hand_condition ?? null,
  };
}

export function serpApiProvider(apiKey: string, fetchFn: typeof fetch = fetch): ProductProvider {
  return {
    async search({ query, minPrice, maxPrice }) {
      const params = new URLSearchParams({
        engine: "google_shopping",
        q: query,
        gl: "in",
        hl: "en",
        google_domain: "google.co.in",
        api_key: apiKey,
      });
      if (minPrice !== undefined) params.set("min_price", String(minPrice));
      if (maxPrice !== undefined) params.set("max_price", String(maxPrice));

      let status: number;
      let body: unknown;
      try {
        const res = await fetchFn(`https://serpapi.com/search.json?${params}`, {
          signal: AbortSignal.timeout(15_000),
        });
        status = res.status;
        body = await res.json().catch(() => null);
      } catch {
        // The original error is dropped on purpose: it can contain the URL with the key.
        throw new ProviderError("unavailable");
      }
      if (status === 401 || status === 403) throw new ProviderError("auth");
      if (status === 429) throw new ProviderError("quota");
      if (status >= 400) throw new ProviderError("unavailable");

      const parsed = responseSchema.safeParse(body);
      if (!parsed.success) throw new ProviderError("bad_response");
      const { shopping_results: items, error } = parsed.data;
      if (!items) {
        // SerpApi reports "no results" as a successful response carrying an error message.
        if (error && !/hasn't returned any results/i.test(error)) {
          throw new ProviderError("unavailable");
        }
        return [];
      }
      const results = items.map(normalizeItem).filter((r) => r !== null);
      if (items.length > 0 && results.length === 0) throw new ProviderError("bad_response");
      return results;
    },
  };
}
