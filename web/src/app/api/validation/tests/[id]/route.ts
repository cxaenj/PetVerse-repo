import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { isStaffRequest, unauthorized } from "@/server/auth";
import { apiError, json, readJson, validate } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UpdateTestSchema = z.object({
  status: z.enum(["pending", "pass", "fail"]),
  notes: z.string().trim().max(500).optional(),
  evidence_url: z.string().trim().max(300).optional(),
});

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  if (!(await isStaffRequest(req))) return unauthorized();
  const { id } = await context.params;
  const v = validate(UpdateTestSchema, await readJson(req));
  if ("response" in v) return v.response;

  const db = getDb();
  const existing = db.select().from(schema.validationTests).where(eq(schema.validationTests.test_id, id)).get();
  if (!existing) return apiError(404, "validation test not found");

  const updated = db
    .update(schema.validationTests)
    .set({
      status: v.data.status,
      notes: v.data.notes ?? existing.notes,
      evidence_url: v.data.evidence_url ?? existing.evidence_url,
      updated_at: new Date().toISOString(),
    })
    .where(eq(schema.validationTests.test_id, id))
    .returning()
    .get();

  return json(updated);
}
