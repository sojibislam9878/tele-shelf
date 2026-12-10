import { NextResponse, type NextRequest } from "next/server";
import { sessionCookieFor, upsertTelegramUser } from "@/lib/auth/accounts";
import { finishLogin, OIDC_COOKIE, readPendingLogin, stateMatches } from "@/lib/auth/telegram-oidc";

function fail(request: NextRequest, error: string) {
  const res = NextResponse.redirect(new URL(`/login?error=${error}`, request.url));
  res.cookies.delete({ name: OIDC_COOKIE, path: "/api/auth/telegram" });
  return res;
}

// GET /api/auth/telegram/callback?code=…&state=…: Telegram sends the user back here.
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  if (params.get("error")) return fail(request, "telegram_cancelled");

  const pending = await readPendingLogin(request.cookies.get(OIDC_COOKIE)?.value);
  const code = params.get("code");
  // Missing/expired cookie or a state mismatch: possible CSRF or a stale tab. Start over.
  if (!pending || !stateMatches(pending.state, params.get("state"))) return fail(request, "telegram_state");
  if (!code) return fail(request, "telegram_failed");

  let identity;
  try {
    identity = await finishLogin(code, pending);
  } catch (e) {
    console.error("[auth/telegram] login failed:", (e as Error)?.message ?? e);
    return fail(request, "telegram_failed");
  }

  const user = await upsertTelegramUser(identity, pending.invite);
  const target = user.status === "PENDING" ? "/pending" : pending.next;
  const res = NextResponse.redirect(new URL(target, request.url));
  res.cookies.delete({ name: OIDC_COOKIE, path: "/api/auth/telegram" });
  res.cookies.set(...(await sessionCookieFor(user)));
  return res;
}
