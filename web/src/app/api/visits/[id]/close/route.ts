import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { isStaffRequest, unauthorized } from "@/server/auth";
import { apiError, json } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  if (!(await isStaffRequest(req))) return unauthorized();
  const { id } = await context.params;
  const visitId = Number(id);
  if (!Number.isInteger(visitId) || visitId <= 0) {
    return apiError(400, "invalid visit id");
  }

  const db = getDb();
  const existing = db.select().from(schema.visits).where(eq(schema.visits.id, visitId)).get();
  if (!existing) {
    return apiError(404, "visit not found");
  }
  if (existing.status === "closed") {
    return json(existing);
  }

  const updated = db
    .update(schema.visits)
    .set({ status: "closed", closed_at: new Date().toISOString() })
    .where(eq(schema.visits.id, visitId))
    .returning()
    .get();

  return json(updated);
}
