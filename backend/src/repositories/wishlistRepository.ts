import type { PrismaClient } from "../generated/prisma/client";
import type { ProductResult } from "../services/products/types";

export interface SavedItem {
  id: string;
  externalId: string;
  name: string;
  imageUrl: string | null;
  productUrl: string;
  history: { price: number; merchant: string; recordedAt: Date }[];
}

export interface WishlistRepository {
  list(userId: string): Promise<SavedItem[]>;
  add(userId: string, item: ProductResult): Promise<void>;
  remove(userId: string, productId: string): Promise<void>;
  /** Adds a history entry when a saved product shows up with a different price. */
  recordPrices(items: ProductResult[]): Promise<void>;
}

export function prismaWishlistRepository(prisma: PrismaClient): WishlistRepository {
  async function record(productId: string, item: ProductResult) {
    if (item.price === null) return;
    const merchant = item.merchant ?? "Unknown";
    const last = await prisma.productPrice.findFirst({
      where: { productId, merchant },
      orderBy: { recordedAt: "desc" },
    });
    if (last && Number(last.price) === item.price) return;
    await prisma.productPrice.create({ data: { productId, merchant, price: item.price, currency: "INR" } });
  }

  return {
    async list(userId) {
      const rows = await prisma.wishlist.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        include: { product: { include: { prices: { orderBy: { recordedAt: "asc" } } } } },
      });
      return rows.map(({ product: p }) => ({
        id: p.id,
        externalId: p.externalId,
        name: p.name,
        imageUrl: p.imageUrl,
        productUrl: p.productUrl,
        history: p.prices.map((h) => ({ price: Number(h.price), merchant: h.merchant, recordedAt: h.recordedAt })),
      }));
    },
    async add(userId, item) {
      const { externalId, source, name, imageUrl, productUrl } = item;
      const data = { name, imageUrl, productUrl };
      const product = await prisma.product.upsert({
        where: { source_externalId: { source, externalId } },
        create: { source, externalId, ...data },
        update: data,
      });
      await prisma.wishlist.upsert({
        where: { userId_productId: { userId, productId: product.id } },
        create: { userId, productId: product.id },
        update: {},
      });
      await record(product.id, item);
    },
    async remove(userId, productId) {
      await prisma.wishlist.deleteMany({ where: { userId, productId } });
    },
    async recordPrices(items) {
      const saved = await prisma.product.findMany({
        where: { externalId: { in: items.map((i) => i.externalId) } },
      });
      for (const product of saved) {
        const item = items.find((i) => i.externalId === product.externalId && i.source === product.source);
        if (item) await record(product.id, item);
      }
    },
  };
}
