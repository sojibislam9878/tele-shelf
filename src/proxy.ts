import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/auth/jwt";

// Guards app pages. API routes check auth themselves (requireSession).
export async function proxy(request: NextRequest) {
  const { pathname, search, searchParams } = request.nextUrl;
  const session = await verifySession(request.cookies.get(SESSION_COOKIE)?.value);

  if (pathname === "/login") {
    // ?relogin=1 lets a user with a cookie but no local Telegram session log in again.
    if (session && !searchParams.has("relogin")) return NextResponse.redirect(new URL("/photos", request.url));
    return NextResponse.next();
  }

  if (!session) {
    const url = new URL("/login", request.url);
    if (pathname !== "/") url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }

  // Photos is home. /gallery was its old address.
  if (pathname === "/" || pathname.startsWith("/gallery")) return NextResponse.redirect(new URL("/photos", request.url));
  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/login", "/files/:path*", "/photos/:path*", "/gallery/:path*", "/updates/:path*", "/collections/:path*", "/albums/:path*", "/documents/:path*", "/screenshots/:path*", "/favourites/:path*", "/people/:path*", "/places/:path*", "/backup/:path*", "/videos/:path*", "/recent/:path*", "/archive/:path*", "/bin/:path*", "/vault/:path*", "/settings/:path*"],
};
