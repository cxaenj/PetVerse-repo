import { z } from "zod";
import { setStage } from "@/server/clinic";
import { guard, idParam } from "@/server/guard";
import { apiError, json, readJson, validate } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ stage: z.enum(["waiting", "in_consult", "done"]) });

/** Vet queue status: Waiting, In consult, Done. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard(req);
  if ("response" in g) return g.response;
  const id = idParam((await ctx.params).id);
  if (!id) return apiError(400, "invalid visit id");
  const v = validate(Body, await readJson(req));
  if ("response" in v) return v.response;
  const row = await setStage(id, v.data.stage, g.user);
  return row ? json(row) : apiError(404, "visit not found");
}
