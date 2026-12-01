import { NextResponse, type NextRequest } from "next/server";
import { STAFF_COOKIE, forbidden, homeFor, readSessionToken, roleAllowed, unauthorized } from "@/server/auth";

/** Staff APIs need the pv_staff cookie. Device endpoints and /api/measurements (POST) use device keys instead. */
const STAFF_API = [
  /^\/api\/stream\/?$/,
  /^\/api\/(tags|visits|pets|validation|flags|care|admin|due|queue)(\/|$)/,
  /^\/api\/measurements\/.+/,
];

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const isApp = pathname === "/app" || pathname.startsWith("/app/");
  const isStaffApi = STAFF_API.some((r) => r.test(pathname));
  if (!isApp && !isStaffApi) return NextResponse.next();

  const session = await readSessionToken(req.cookies.get(STAFF_COOKIE)?.value);
  if (session) {
    if (roleAllowed(pathname, session.role)) return NextResponse.next();
    if (isStaffApi) return forbidden();
    const url = req.nextUrl.clone();
    url.pathname = homeFor(session.role);
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (isStaffApi) return unauthorized();
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  url.searchParams.set("next", pathname + search);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    "/app", "/app/:path*", "/api/stream", "/api/tags/:path*", "/api/visits/:path*", "/api/pets/:path*",
    "/api/validation/:path*", "/api/flags/:path*", "/api/care/:path*", "/api/admin/:path*", "/api/due/:path*",
    "/api/queue/:path*", "/api/measurements/:path+",
  ],
};
