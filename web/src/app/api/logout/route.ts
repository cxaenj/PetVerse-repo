import { clearedCookie } from "@/server/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return Response.json({ ok: true }, { headers: { "set-cookie": clearedCookie(req), "cache-control": "no-store" } });
}
