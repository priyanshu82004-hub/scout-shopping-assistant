import type { CookieOptions, Request, Response } from "express";
import type { Env } from "../config/env";
import { SESSION_COOKIE } from "../middleware/auth";
import { EmailTakenError, type UserRecord, type UserRepository } from "../repositories/userRepository";
import { hashPassword, verifyPassword } from "../services/password";
import { SESSION_SECONDS, signToken } from "../services/token";
import { fail, ok } from "../utils/response";
import { signinSchema, signupSchema } from "../validators/auth";

// Never return passwordHash or tokenVersion to clients.
const publicUser = ({ id, email, name }: UserRecord) => ({ id, email, name });

export function authController(env: Env, users: UserRepository) {
  const cookie: CookieOptions = {
    httpOnly: true,
    sameSite: "lax",
    secure: env.COOKIE_SECURE,
    path: "/",
  };
  // Compared against when the email is unknown, so both failures take similar time.
  const dummyHash = hashPassword("dummy-password-for-timing");

  const startSession = (res: Response, user: UserRecord) => {
    const token = signToken({ userId: user.id, tokenVersion: user.tokenVersion }, env.JWT_SECRET);
    res.cookie(SESSION_COOKIE, token, { ...cookie, maxAge: SESSION_SECONDS * 1000 });
  };

  const invalidInput = (res: Response, fields: PropertyKey[]) =>
    res.status(400).json(fail("VALIDATION", `Invalid fields: ${[...new Set(fields)].join(", ")}`));

  return {
    async signup(req: Request, res: Response) {
      const input = signupSchema.safeParse(req.body ?? {});
      if (!input.success) return void invalidInput(res, input.error.issues.map((i) => i.path[0] ?? "body"));
      const { email, name, password } = input.data;
      try {
        const user = await users.create({ email, name, passwordHash: await hashPassword(password) });
        startSession(res, user);
        res.status(201).json(ok(publicUser(user)));
      } catch (error) {
        if (!(error instanceof EmailTakenError)) throw error;
        res.status(409).json(fail("EMAIL_TAKEN", "An account with this email already exists"));
      }
    },

    async signin(req: Request, res: Response) {
      const input = signinSchema.safeParse(req.body ?? {});
      if (!input.success) return void invalidInput(res, input.error.issues.map((i) => i.path[0] ?? "body"));
      const user = await users.findByEmail(input.data.email);
      const valid = await verifyPassword(input.data.password, user?.passwordHash ?? (await dummyHash));
      if (!user || !valid) {
        return void res.status(401).json(fail("BAD_CREDENTIALS", "Wrong email or password"));
      }
      startSession(res, user);
      res.json(ok(publicUser(user)));
    },

    me(_req: Request, res: Response) {
      res.json(ok(publicUser(res.locals.user as UserRecord)));
    },

    /** Ends every session for this user, not just the current browser's. */
    async logout(_req: Request, res: Response) {
      await users.bumpTokenVersion((res.locals.user as UserRecord).id);
      res.clearCookie(SESSION_COOKIE, cookie);
      res.json(ok(null));
    },
  };
}
