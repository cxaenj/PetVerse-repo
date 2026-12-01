import { z } from "zod";
import { resolveFlag } from "@/server/clinic";
import { guard, idParam } from "@/server/guard";
import { apiError, json, readJson, validate } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("confirm") }),
  z.object({ action: z.literal("reweigh") }),
  z.object({ action: z.literal("dismiss") }),
  z.object({ action: z.literal("reassign"), pet_id: z.number().int().positive() }),
  z.object({ action: z.literal("link"), pet_id: z.number().int().positive() }),
]);

/** Resolve a flag. Weight: confirm | reassign | reweigh. Unknown tag: link | dismiss. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard(req);
  if ("response" in g) return g.response;
  const id = idParam((await ctx.params).id);
  if (!id) return apiError(400, "invalid flag id");
  const v = validate(Body, await readJson(req));
  if ("response" in v) return v.response;
  const r = await resolveFlag(id, v.data, g.user);
  return r.ok ? json({ ok: true }) : apiError(r.status, r.error);
}
