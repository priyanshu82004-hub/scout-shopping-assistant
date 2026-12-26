import jwt from "jsonwebtoken";

export const SESSION_SECONDS = 7 * 24 * 60 * 60;

export interface Session {
  userId: string;
  tokenVersion: number;
}

export const signToken = (session: Session, secret: string) =>
  jwt.sign({ v: session.tokenVersion }, secret, {
    algorithm: "HS256",
    subject: session.userId,
    expiresIn: SESSION_SECONDS,
  });

export function verifyToken(token: string, secret: string): Session | null {
  try {
    const payload = jwt.verify(token, secret, { algorithms: ["HS256"] });
    if (typeof payload === "string" || !payload.sub || typeof payload.v !== "number") return null;
    return { userId: payload.sub, tokenVersion: payload.v };
  } catch {
    return null;
  }
}
