import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { normalizeUid } from "@/lib/uid";
import { isStaffRequest, unauthorized } from "@/server/auth";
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

/** Assign a tag to a pet (registered_at = now) or unassign it (pet_id null, registered_at null). */
export async function POST(req: Request) {
  if (!(await isStaffRequest(req))) return unauthorized();
  const v = validate(AssignSchema, await readJson(req));
  if ("response" in v) return v.response;
  const { uid, pet_id } = v.data;
  const db = getDb();
  if (pet_id !== null && !db.select({ id: schema.pets.id }).from(schema.pets).where(eq(schema.pets.id, pet_id)).get()) {
    return apiError(404, "pet not found");
  }
  const set = { pet_id, registered_at: pet_id === null ? null : new Date().toISOString() };
  const row = db.insert(schema.tags).values({ uid, ...set })
    .onConflictDoUpdate({ target: schema.tags.uid, set }).returning().get();
  return json(row);
}
