import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/auth/jwt";

// Guards app pages. API routes check auth themselves (requireSession).
export async function proxy(request: NextRequest) {
  const { pathname, search, searchParams } = request.nextUrl;
  const session = await verifySession(request.cookies.get(SESSION_COOKIE)?.value);

  if (pathname === "/login") {
    // ?relogin=1 lets a user with a cookie but no local Telegram session log in again.
    if (session && !searchParams.has("relogin")) return NextResponse.redirect(new URL("/files", request.url));
    return NextResponse.next();
  }

  if (!session) {
    const url = new URL("/login", request.url);
    if (pathname !== "/") url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }

  if (pathname === "/") return NextResponse.redirect(new URL("/files", request.url));
  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/login", "/files/:path*", "/gallery/:path*", "/vault/:path*", "/settings/:path*"],
};
