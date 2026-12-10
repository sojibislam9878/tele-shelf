import { NextResponse, type NextRequest } from "next/server";
import { beginLogin, callbackUrl, OIDC_COOKIE, OIDC_COOKIE_MAX_AGE, safeNext, telegramLoginConfigured } from "@/lib/auth/telegram-oidc";

// GET /api/auth/telegram/start?next=/photos&invite=CODE: sends the browser to Telegram to log in.
export async function GET(request: NextRequest) {
  if (!telegramLoginConfigured()) {
    return NextResponse.redirect(new URL("/login?error=telegram_unavailable", request.url));
  }
  const params = request.nextUrl.searchParams;
  const invite = params.get("invite")?.trim().slice(0, 64) || undefined;
  const { url, cookie } = await beginLogin({
    redirectUri: callbackUrl(request.url),
    next: safeNext(params.get("next")),
    invite,
  });

  const res = NextResponse.redirect(url);
  res.cookies.set(OIDC_COOKIE, cookie, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax", // sent on Telegram's top-level redirect back to us
    path: "/api/auth/telegram",
    maxAge: OIDC_COOKIE_MAX_AGE,
  });
  return res;
}
