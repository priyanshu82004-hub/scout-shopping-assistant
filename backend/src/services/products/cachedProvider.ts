import type { ProductProvider, ProductQuery, ProductResult } from "./types";

export interface SearchOutcome {
  results: ProductResult[];
  fetchedAt: string;
}

/** In-memory cache that protects the provider quota. Failed searches are not kept. */
export function cachedSearch(provider: ProductProvider, ttlMs = 6 * 3600_000, maxEntries = 200) {
  const cache = new Map<string, { expires: number; value: Promise<SearchOutcome> }>();

  return (query: ProductQuery): Promise<SearchOutcome> => {
    const key = JSON.stringify([query.query.toLowerCase(), query.minPrice, query.maxPrice]);
    const hit = cache.get(key);
    if (hit && hit.expires > Date.now()) return hit.value;

    const value = provider
      .search(query)
      .then((results) => ({ results, fetchedAt: new Date().toISOString() }));
    cache.set(key, { expires: Date.now() + ttlMs, value });
    value.catch(() => cache.delete(key));
    if (cache.size > maxEntries) cache.delete(cache.keys().next().value as string);
    return value;
  };
}
