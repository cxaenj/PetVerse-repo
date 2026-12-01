import { setStage } from "@/server/clinic";
import { guard, idParam } from "@/server/guard";
import { apiError, json } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Kept for older clients: same as stage "done". */
export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const g = await guard(req);
  if ("response" in g) return g.response;
  const id = idParam((await context.params).id);
  if (!id) return apiError(400, "invalid visit id");
  const row = await setStage(id, "done", g.user);
  return row ? json(row) : apiError(404, "visit not found");
}
