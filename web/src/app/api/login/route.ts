import { z } from "zod";
import { createSessionToken, homeFor, sessionCookie } from "@/server/auth";
import { apiError, readJson, validate } from "@/server/http";
import { audit, authenticate } from "@/server/users";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LoginSchema = z.object({ email: z.string().trim().max(200), password: z.string().max(200) });

/** Email + password. The role comes from the account, so the client never chooses it. */
export async function POST(req: Request) {
  const v = validate(LoginSchema, await readJson(req));
  if ("response" in v) return v.response;
  const user = await authenticate(v.data.email, v.data.password);
  if (!user) return apiError(401, "wrong email or password");
  const token = await createSessionToken(user.id, user.role);
  await audit({ id: user.id, name: user.name }, "user.sign_in", "user", user.id);
  return Response.json(
    { ok: true, role: user.role, name: user.name, home: homeFor(user.role) },
    { headers: { "set-cookie": sessionCookie(req, token), "cache-control": "no-store" } },
  );
}
