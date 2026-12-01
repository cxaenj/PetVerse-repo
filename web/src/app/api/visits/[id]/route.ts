import { z } from "zod";
import { getVisitRecord, saveVisitRecord } from "@/server/clinic";
import { guard, idParam } from "@/server/guard";
import { apiError, json, readJson, validate } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const text = (max: number) => z.string().trim().max(max).nullish().transform((v) => (v ? v : null));

const Body = z.object({
  reason: text(200).optional(),
  notes: text(4000).optional(),
  diagnosis: text(1000).optional(),
  /** Care item ids given at this visit. */
  give: z.array(z.number().int().positive()).max(50).optional(),
  /** Care record ids (from this visit) to undo. */
  remove: z.array(z.number().int().positive()).max(50).optional(),
  /** true = Mark as done. */
  done: z.boolean().optional(),
});

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard(req);
  if ("response" in g) return g.response;
  const id = idParam((await ctx.params).id);
  if (!id) return apiError(400, "invalid visit id");
  const r = await getVisitRecord(id);
  return r ? json(r) : apiError(404, "visit not found");
}

/** Visit Record: Save (and optionally Mark as done). Vets and admins only. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard(req, ["vet", "admin"]);
  if ("response" in g) return g.response;
  const id = idParam((await ctx.params).id);
  if (!id) return apiError(400, "invalid visit id");
  const v = validate(Body, await readJson(req));
  if ("response" in v) return v.response;
  const { done, ...d } = v.data;
  const r = await saveVisitRecord(id, d, g.user, done === true);
  return r ? json(r) : apiError(404, "visit not found");
}
