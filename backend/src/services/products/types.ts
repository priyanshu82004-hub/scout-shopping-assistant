export interface ProductQuery {
  query: string;
  minPrice?: number;
  maxPrice?: number;
}

/** Only source data. Anything the source does not supply is null, never guessed. */
export interface ProductResult {
  externalId: string;
  source: string;
  name: string;
  merchant: string | null;
  price: number | null;
  currency: "INR" | null;
  rating: number | null;
  reviewCount: number | null;
  imageUrl: string | null;
  productUrl: string;
  snippet: string | null;
  condition: string | null;
}

export interface ProductProvider {
  search(query: ProductQuery): Promise<ProductResult[]>;
}

export class ProviderError extends Error {
  constructor(readonly reason: "unavailable" | "quota" | "auth" | "bad_response") {
    super(`Product provider error: ${reason}`);
  }
}
