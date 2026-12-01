import { z } from "zod";
import { updateCareItem } from "@/server/clinic";
import { guard, idParam } from "@/server/guard";
import { apiError, json, readJson, validate } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  kind: z.enum(["vaccine", "test"]).optional(),
  species: z.enum(["cat", "dog", "both"]).optional(),
  interval_days: z.number().int().min(1).max(3650).optional(),
  active: z.boolean().optional(),
});

/** Edit or retire (active=false) a care schedule item. Records already given keep their due dates. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard(req, ["admin"]);
  if ("response" in g) return g.response;
  const id = idParam((await ctx.params).id);
  if (!id) return apiError(400, "invalid item id");
  const v = validate(Body, await readJson(req));
  if ("response" in v) return v.response;
  const row = await updateCareItem(id, v.data, g.user);
  return row ? json(row) : apiError(404, "item not found");
}
