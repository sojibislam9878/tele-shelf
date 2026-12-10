// JWT helpers. No Node-only imports, so this also works inside proxy.ts.
import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "ts_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

/** What a user may do right now. Only ACTIVE can use the app. EXPIRED = ACTIVE but past accessUntil. */
export type Access = "PENDING" | "ACTIVE" | "SUSPENDED" | "EXPIRED";
const LIMITED: Access[] = ["PENDING", "SUSPENDED", "EXPIRED"];

export type SessionClaims = {
  sub: string; // User.id
  tg: string; // Telegram user id (string: BigInt-safe)
  role: "ADMIN" | "USER";
  /** Access when the cookie was issued. Missing in older tokens = ACTIVE. The server re-checks the database. */
  status: Access;
};

function secret() {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) throw new Error("JWT_SECRET missing or shorter than 32 chars");
  return new TextEncoder().encode(s);
}

export async function signSession(claims: SessionClaims): Promise<string> {
  return new SignJWT({ tg: claims.tg, role: claims.role, ...(claims.status !== "ACTIVE" ? { st: claims.status } : {}) })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE}s`)
    .sign(secret());
}

export async function verifySession(token: string | undefined): Promise<SessionClaims | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    if (!payload.sub || typeof payload.tg !== "string") return null;
    return {
      sub: payload.sub,
      tg: payload.tg,
      role: payload.role === "ADMIN" ? "ADMIN" : "USER",
      status: LIMITED.includes(payload.st as Access) ? (payload.st as Access) : "ACTIVE",
    };
  } catch {
    return null;
  }
}
