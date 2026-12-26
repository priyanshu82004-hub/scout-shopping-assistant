import { EmailTakenError, type UserRecord, type UserRepository } from "../src/repositories/userRepository";

export function fakeUsers(): UserRepository {
  const rows: UserRecord[] = [];
  return {
    async create(data) {
      if (rows.some((u) => u.email === data.email)) throw new EmailTakenError();
      const user = { id: `u${rows.length + 1}`, tokenVersion: 0, ...data };
      rows.push(user);
      return { ...user };
    },
    findByEmail: async (email) => rows.find((u) => u.email === email) ?? null,
    findById: async (id) => rows.find((u) => u.id === id) ?? null,
    async bumpTokenVersion(id) {
      const user = rows.find((u) => u.id === id);
      if (user) user.tokenVersion += 1;
    },
  };
}
