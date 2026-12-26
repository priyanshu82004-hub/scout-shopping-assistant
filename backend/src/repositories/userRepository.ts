import type { PrismaClient } from "../generated/prisma/client";

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  tokenVersion: number;
}

export class EmailTakenError extends Error {}

export interface UserRepository {
  create(data: { email: string; name: string; passwordHash: string }): Promise<UserRecord>;
  findByEmail(email: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  bumpTokenVersion(id: string): Promise<void>;
}

export function prismaUserRepository(prisma: PrismaClient): UserRepository {
  return {
    async create(data) {
      try {
        return await prisma.user.create({ data });
      } catch (error) {
        // P2002: unique constraint violation (also covers concurrent signups).
        if ((error as { code?: string }).code === "P2002") throw new EmailTakenError();
        throw error;
      }
    },
    findByEmail: (email) => prisma.user.findUnique({ where: { email } }),
    findById: (id) => prisma.user.findUnique({ where: { id } }),
    async bumpTokenVersion(id) {
      await prisma.user.update({ where: { id }, data: { tokenVersion: { increment: 1 } } });
    },
  };
}
