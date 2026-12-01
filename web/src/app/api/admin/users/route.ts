import { publish } from "@/lib/bus";
import { z } from "zod";
import { ROLES } from "@/server/auth";
import { guard } from "@/server/guard";
import { apiError, json, readJson, validate } from "@/server/http";
import { audit, createUser, listUsers } from "@/server/users";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email").max(200),
  name: z.string().trim().min(1, "Name is required").max(80),
  role: z.enum(ROLES),
  password: z.string().min(8, "Password needs at least 8 characters").max(200),
});

export async function GET(req: Request) {
  const g = await guard(req, ["admin"]);
  if ("response" in g) return g.response;
  return json(await listUsers());
}

export async function POST(req: Request) {
  const g = await guard(req, ["admin"]);
  if ("response" in g) return g.response;
  const v = validate(Body, await readJson(req));
  if ("response" in v) return v.response;
  if ((await listUsers()).some((u) => u.email === v.data.email)) return apiError(409, "An account with this email already exists");
  const u = await createUser(v.data);
  await audit(g.user, "user.create", "user", u.id, `${u.email} as ${u.role}`);
  publish({ type: "changed", scope: "admin", at: new Date().toISOString() });
  return json(u, 201);
}
