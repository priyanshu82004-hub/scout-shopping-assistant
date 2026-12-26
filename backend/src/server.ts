import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { createApp } from "./app";
import { loadEnv } from "./config/env";
import { PrismaClient } from "./generated/prisma/client";
import { prismaUserRepository } from "./repositories/userRepository";
import { prismaConversationRepository } from "./repositories/conversationRepository";
import { geminiIntent, geminiRecommender, geminiShoppingAgent } from "./services/intent";
import { prismaWishlistRepository } from "./repositories/wishlistRepository";
import { serpApiProvider } from "./services/products/serpapiProvider";

const env = loadEnv();
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: env.DATABASE_URL }),
});
const app = createApp(env, {
  products: env.SERPAPI_API_KEY ? serpApiProvider(env.SERPAPI_API_KEY) : null,
  intent: env.AI_API_KEY ? geminiIntent(env.AI_API_KEY) : null,
  agent: env.AI_API_KEY ? geminiShoppingAgent(env.AI_API_KEY) : null,
  recommend: env.AI_API_KEY ? geminiRecommender(env.AI_API_KEY) : null,
  users: prismaUserRepository(prisma),
  conversations: prismaConversationRepository(prisma),
  wishlist: prismaWishlistRepository(prisma),
  pingDb: async () => {
    await prisma.$queryRaw`SELECT 1`;
  },
});

const server = app.listen(env.PORT, () => console.log(`API listening on :${env.PORT}`));

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(() => void prisma.$disconnect().then(() => process.exit(0)));
  });
}
