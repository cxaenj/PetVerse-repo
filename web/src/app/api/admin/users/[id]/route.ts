import { publish } from "@/lib/bus";
import { z } from "zod";
import { ROLES } from "@/server/auth";
import { guard, idParam } from "@/server/guard";
import { apiError, json, readJson, validate } from "@/server/http";
import { audit, getUser, listUsers, updateUser } from "@/server/users";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  role: z.enum(ROLES).optional(),
  active: z.boolean().optional(),
  password: z.string().min(8, "Password needs at least 8 characters").max(200).optional(),
});

/** Edit a staff account: name, role, active, or reset the password. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard(req, ["admin"]);
  if ("response" in g) return g.response;
  const id = idParam((await ctx.params).id);
  if (!id) return apiError(400, "invalid user id");
  const v = validate(Body, await readJson(req));
  if ("response" in v) return v.response;
  const before = await getUser(id);
  if (!before) return apiError(404, "user not found");
  // Never lock the clinic out: keep at least one active admin.
  const losesAdmin = before.role === "admin" && before.active && (v.data.active === false || (v.data.role && v.data.role !== "admin"));
  if (losesAdmin && (await listUsers()).filter((u) => u.role === "admin" && u.active).length <= 1) {
    return apiError(409, "Keep at least one active admin");
  }
  const u = await updateUser(id, v.data);
  const what = Object.keys(v.data).map((k) => (k === "password" ? "password reset" : k)).join(", ");
  await audit(g.user, "user.update", "user", id, `${before.email}: ${what}`);
  publish({ type: "changed", scope: "admin", at: new Date().toISOString() });
  return json(u);
}
