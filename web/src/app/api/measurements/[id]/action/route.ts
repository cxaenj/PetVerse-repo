import { z } from "zod";
import { actOnReading } from "@/server/clinic";
import { guard } from "@/server/guard";
import { apiError, json, readJson, validate } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("confirm") }),
  z.object({ action: z.literal("reweigh") }),
  z.object({ action: z.literal("reassign"), pet_id: z.number().int().positive() }),
]);

/** Live intake buttons: Confirm, Re-weigh, Reassign (to another pet). */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard(req);
  if ("response" in g) return g.response;
  const v = validate(Body, await readJson(req));
  if ("response" in v) return v.response;
  const { id } = await ctx.params;
  const r = await actOnReading(id, v.data, g.user);
  return r.ok ? json({ ok: true }) : apiError(r.status, r.error);
}
