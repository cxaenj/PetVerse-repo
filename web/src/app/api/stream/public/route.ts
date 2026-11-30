import { publicProjection, sseResponse } from "@/server/sse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Public stream for the showcase: live and saved weights only. */
export async function GET(req: Request) {
  return sseResponse(req, publicProjection);
}
