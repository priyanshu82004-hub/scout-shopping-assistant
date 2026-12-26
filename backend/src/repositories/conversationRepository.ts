import type { PrismaClient } from "../generated/prisma/client";

export type StoredChatMessage = { role: "USER" | "ASSISTANT"; content: string; createdAt: Date };
export type ConversationSummary = { id: string; title: string; createdAt: Date; updatedAt: Date };

export interface ConversationRepository {
  create(userId: string, title: string): Promise<ConversationSummary>;
  list(userId: string): Promise<ConversationSummary[]>;
  messages(userId: string, conversationId: string, limit?: number): Promise<StoredChatMessage[] | null>;
  append(userId: string, conversationId: string, role: "USER" | "ASSISTANT", content: string): Promise<void>;
}

export function prismaConversationRepository(prisma: PrismaClient): ConversationRepository {
  return {
    create: (userId, title) => prisma.conversation.create({
      data: { userId, title: title.slice(0, 80) || "New shopping chat" },
      select: { id: true, title: true, createdAt: true, updatedAt: true },
    }),
    list: (userId) => prisma.conversation.findMany({
      where: { userId }, orderBy: { updatedAt: "desc" }, take: 30,
      select: { id: true, title: true, createdAt: true, updatedAt: true },
    }),
    async messages(userId, conversationId, limit = 16) {
      const conversation = await prisma.conversation.findFirst({ where: { id: conversationId, userId }, select: { id: true } });
      if (!conversation) return null;
      const rows = await prisma.message.findMany({
        where: { conversationId }, orderBy: { createdAt: "desc" }, take: limit,
        select: { role: true, content: true, createdAt: true },
      });
      return rows.reverse() as StoredChatMessage[];
    },
    async append(userId, conversationId, role, content) {
      const owned = await prisma.conversation.findFirst({ where: { id: conversationId, userId }, select: { id: true } });
      if (!owned) throw new Error("Conversation not found");
      await prisma.$transaction([
        prisma.message.create({ data: { conversationId, role, content } }),
        prisma.conversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } }),
      ]);
    },
  };
}
