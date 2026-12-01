import { z } from "zod";
import { eq } from "drizzle-orm";
import { linkTag } from "@/server/clinic";
import { guard } from "@/server/guard";
import { getDb, schema } from "@/db/client";
import { normalizeUid } from "@/lib/uid";
import { apiError, json, readJson, validate } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const AssignSchema = z.object({
  uid: z.string().transform((v, ctx) => {
    const n = normalizeUid(v);
    if (!n) { ctx.addIssue({ code: "custom", message: "uid must be 8-20 hex chars" }); return z.NEVER; }
    return n;
  }),
  pet_id: z.number().int().positive().nullable(),
});

/** Link a tag to a pet (registered_at = now) or unlink it (pet_id null). Resolves its unknown-tag flag. */
export async function POST(req: Request) {
  const g = await guard(req);
  if ("response" in g) return g.response;
  const v = validate(AssignSchema, await readJson(req));
  if ("response" in v) return v.response;
  const { uid, pet_id } = v.data;
  const db = getDb();
  if (pet_id !== null && (await db.select({ id: schema.pets.id }).from(schema.pets).where(eq(schema.pets.id, pet_id))).length === 0) {
    return apiError(404, "pet not found");
  }
  return json(await linkTag(uid, pet_id, g.user));
}
