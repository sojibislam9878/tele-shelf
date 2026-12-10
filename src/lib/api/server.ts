import "server-only";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import type { SessionClaims } from "@/lib/auth/jwt";
import { ACCESS_MESSAGES, currentAccess, isOwner } from "@/lib/auth/access";

/** JSON response that serializes BigInt (Prisma ids/sizes) as strings. */
export function json(data: unknown, init?: ResponseInit) {
  const body = JSON.stringify(data, (_k, v) => (typeof v === "bigint" ? v.toString() : v));
  return new Response(body, {
    ...init,
    headers: { "content-type": "application/json", ...init?.headers },
  });
}

export function error(status: number, code: string, message?: string) {
  return json({ error: code, message: message ?? code }, { status });
}

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message?: string,
  ) {
    super(message ?? code);
  }
}

/** Any signed-in user, including one still waiting for verification. */
export async function requireAnySession(): Promise<SessionClaims> {
  const s = await getSession();
  if (!s) throw new HttpError(401, "unauthorized");
  return s;
}

/**
 * A signed-in user who may use the app right now. Checked against the database (briefly cached),
 * so suspension, expiry and role changes apply without waiting for the cookie to refresh.
 */
export async function requireSession(): Promise<SessionClaims> {
  const s = await requireAnySession();
  const now = await currentAccess(s.sub);
  if (!now) throw new HttpError(401, "unauthorized");
  if (now.access !== "ACTIVE") throw new HttpError(403, "access_limited", ACCESS_MESSAGES[now.access]);
  return { ...s, role: now.role, status: "ACTIVE" };
}

/** Owner or admin: day-to-day management (approve, pause, access dates, invites). */
export async function requireAdmin(): Promise<SessionClaims & { owner: boolean }> {
  const s = await requireSession();
  const owner = isOwner(s.tg);
  if (s.role !== "ADMIN" && !owner) throw new HttpError(403, "forbidden");
  return { ...s, owner };
}

/** Owner only (ADMIN_TELEGRAM_IDS): roles and deleting accounts. */
export async function requireOwner(): Promise<SessionClaims & { owner: true }> {
  const s = await requireAdmin();
  if (!s.owner) throw new HttpError(403, "owner_only", "Only an owner can do this.");
  return { ...s, owner: true };
}

export async function parseBody<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new HttpError(400, "invalid_json");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, "invalid_body", z.prettifyError(parsed.error));
  return parsed.data;
}

/** Wraps a route handler so HttpErrors become JSON responses. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (e) {
      unstable_rethrow(e); // let Next's internal control-flow errors through
      if (e instanceof HttpError) return error(e.status, e.code, e.message);
      console.error(e);
      return error(500, "internal_error");
    }
  };
}
