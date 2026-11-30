import { NextResponse, type NextRequest } from "next/server";
import { STAFF_COOKIE, unauthorized, verifyStaffToken } from "@/server/auth";

/** Staff APIs need the pv_staff cookie. Device endpoints and /api/measurements use device keys instead. */
const STAFF_API = [/^\/api\/stream\/?$/, /^\/api\/(tags|visits|pets|validation)(\/|$)/];

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const isApp = pathname === "/app" || pathname.startsWith("/app/");
  const isStaffApi = STAFF_API.some((r) => r.test(pathname));
  if (!isApp && !isStaffApi) return NextResponse.next();

  if (await verifyStaffToken(req.cookies.get(STAFF_COOKIE)?.value)) return NextResponse.next();

  if (isStaffApi) return unauthorized();
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  url.searchParams.set("next", pathname + search);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/app", "/app/:path*", "/api/stream", "/api/tags/:path*", "/api/visits/:path*", "/api/pets/:path*", "/api/validation/:path*"],
};
