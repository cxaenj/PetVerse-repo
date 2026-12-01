import { publish } from "@/lib/bus";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { guard } from "@/server/guard";
import { apiError, json } from "@/server/http";
import { audit } from "@/server/users";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Record that the scale was just calibrated. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard(req, ["admin"]);
  if ("response" in g) return g.response;
  const { id } = await ctx.params;
  const at = new Date().toISOString();
  const [row] = await getDb().update(schema.devices).set({ calibrated_at: at }).where(eq(schema.devices.id, id)).returning();
  if (!row) return apiError(404, "device not found");
  await audit(g.user, "device.calibrated", "device", id);
  publish({ type: "changed", scope: "admin", at: new Date().toISOString() });
  return json(row);
}
