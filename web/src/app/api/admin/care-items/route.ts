import { z } from "zod";
import { createCareItem, listCareItems } from "@/server/clinic";
import { guard } from "@/server/guard";
import { json, readJson, validate } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CareItemBody = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  kind: z.enum(["vaccine", "test"]),
  species: z.enum(["cat", "dog", "both"]),
  interval_days: z.number().int().min(1, "Interval must be at least 1 day").max(3650),
});

export async function GET(req: Request) {
  const g = await guard(req);
  if ("response" in g) return g.response;
  return json(await listCareItems());
}

export async function POST(req: Request) {
  const g = await guard(req, ["admin"]);
  if ("response" in g) return g.response;
  const v = validate(CareItemBody, await readJson(req));
  if ("response" in v) return v.response;
  return json(await createCareItem(v.data, g.user), 201);
}
