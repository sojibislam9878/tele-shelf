import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, SignJWT } from "jose";

// Telegram Login via OpenID Connect (authorization code flow + PKCE S256).
// Docs: https://core.telegram.org/bots/telegram-login
// Discovery: https://oauth.telegram.org/.well-known/openid-configuration
const ISSUER = "https://oauth.telegram.org";
const AUTH_URL = `${ISSUER}/auth`;
const TOKEN_URL = `${ISSUER}/token`;
const JWKS = createRemoteJWKSet(new URL(`${ISSUER}/.well-known/jwks.json`));

export const OIDC_COOKIE = "ts_tg_oidc";
export const OIDC_COOKIE_MAX_AGE = 10 * 60; // the round trip to Telegram must finish within 10 minutes

export function telegramLoginConfigured() {
  return !!(process.env.TELEGRAM_CLIENT_ID && process.env.TELEGRAM_CLIENT_SECRET);
}

function config() {
  const clientId = process.env.TELEGRAM_CLIENT_ID;
  const clientSecret = process.env.TELEGRAM_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("TELEGRAM_CLIENT_ID / TELEGRAM_CLIENT_SECRET are not set");
  return { clientId, clientSecret };
}

/** TELEGRAM_CALLBACK_URL if set, else /api/auth/telegram/callback on the current origin. */
export function callbackUrl(requestUrl: string) {
  return process.env.TELEGRAM_CALLBACK_URL || new URL("/api/auth/telegram/callback", requestUrl).toString();
}

const b64url = (buf: Buffer) => buf.toString("base64url");

function secret() {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) throw new Error("JWT_SECRET missing or shorter than 32 chars");
  return new TextEncoder().encode(s);
}

/** What we keep (signed, HttpOnly cookie) between the redirect to Telegram and the callback. */
export type PendingLogin = { state: string; verifier: string; redirectUri: string; next: string; invite?: string };

/** Builds the Telegram authorization URL and the signed cookie value that must accompany it. */
export async function beginLogin(opts: { redirectUri: string; next: string; invite?: string }) {
  const { clientId } = config();
  const state = b64url(randomBytes(32));
  const verifier = b64url(randomBytes(48)); // 64 chars, within PKCE's 43–128
  const challenge = b64url(createHash("sha256").update(verifier).digest());

  const url = new URL(AUTH_URL);
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: opts.redirectUri,
    response_type: "code",
    scope: "openid profile",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();

  const pending: PendingLogin = { state, verifier, ...opts };
  const cookie = await new SignJWT(pending)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${OIDC_COOKIE_MAX_AGE}s`)
    .sign(secret());
  return { url: url.toString(), cookie };
}

export async function readPendingLogin(cookie: string | undefined): Promise<PendingLogin | null> {
  if (!cookie) return null;
  try {
    const { payload } = await jwtVerify(cookie, secret(), { algorithms: ["HS256"] });
    const p = payload as unknown as PendingLogin;
    return typeof p.state === "string" && typeof p.verifier === "string" && typeof p.redirectUri === "string" ? p : null;
  } catch {
    return null;
  }
}

export function stateMatches(expected: string, got: string | null) {
  if (!got) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(got);
  return a.length === b.length && timingSafeEqual(a, b);
}

export type TelegramOidcUser = { telegramId: string; firstName: string | null; username: string | null };

/** Exchanges the code server-side, verifies the ID token, and returns the Telegram user. */
export async function finishLogin(code: string, pending: PendingLogin): Promise<TelegramOidcUser> {
  const { clientId, clientSecret } = config();
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: pending.redirectUri,
      client_id: clientId,
      code_verifier: pending.verifier,
    }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Telegram token exchange failed (${res.status})`);
  const tokens = (await res.json()) as { id_token?: string };
  if (!tokens.id_token) throw new Error("Telegram returned no ID token");

  // Signature via Telegram's JWKS; issuer, audience (our bot / client id) and expiry checked by jose.
  const { payload } = await jwtVerify(tokens.id_token, JWKS, {
    issuer: ISSUER,
    audience: clientId,
    algorithms: ["RS256", "ES256", "EdDSA"],
    requiredClaims: ["sub", "exp", "iat"],
    clockTolerance: 30,
  });

  // The numeric Telegram user id comes in the `id` claim (profile scope). Usernames can change; never key on them.
  const rawId = payload.id;
  const telegramId =
    typeof rawId === "number" && Number.isSafeInteger(rawId) && rawId > 0
      ? String(rawId)
      : typeof rawId === "string" && /^\d{1,20}$/.test(rawId)
        ? rawId
        : null;
  if (!telegramId) throw new Error("Telegram ID token has no user id");

  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  return {
    telegramId,
    firstName: str(payload.given_name) ?? str(payload.name),
    username: str(payload.preferred_username),
  };
}

/** Only same-site relative paths, so the login can't be used as an open redirect. */
export function safeNext(next: string | null | undefined) {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/photos";
}
