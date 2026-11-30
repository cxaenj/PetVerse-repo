import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { isStaffRequest, unauthorized } from "@/server/auth";
import { apiError, json, readJson, validate } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CreateTrialSchema = z.object({
  test_id: z.string().regex(/^T(0[1-9]|10)$/),
  reference_kg: z.number().finite().positive().max(60),
  measured_kg: z.number().finite().positive().max(60),
  notes: z.string().trim().max(300).optional().default(""),
});

export async function POST(req: Request) {
  if (!(await isStaffRequest(req))) return unauthorized();
  const v = validate(CreateTrialSchema, await readJson(req));
  if ("response" in v) return v.response;

  const db = getDb();
  const test = db.select().from(schema.validationTests).where(eq(schema.validationTests.test_id, v.data.test_id)).get();
  if (!test) return apiError(404, "validation test not found");

  const row = db
    .insert(schema.validationTrials)
    .values({
      test_id: v.data.test_id,
      reference_kg: Math.round(v.data.reference_kg * 1000) / 1000,
      measured_kg: Math.round(v.data.measured_kg * 1000) / 1000,
      notes: v.data.notes,
      at: new Date().toISOString(),
    })
    .returning()
    .get();

  return json(row, 201);
}
