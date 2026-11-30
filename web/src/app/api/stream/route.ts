import { isStaffRequest, unauthorized } from "@/server/auth";
import { sseResponse } from "@/server/sse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Staff stream: every bus event. Middleware also guards this path; checked here too. */
export async function GET(req: Request) {
  if (!(await isStaffRequest(req))) return unauthorized();
  return sseResponse(req, (e) => e);
}
