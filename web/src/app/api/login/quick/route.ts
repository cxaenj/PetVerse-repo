import { z } from "zod";
import { createSessionToken, homeFor, sessionCookie } from "@/server/auth";
import { apiError, readJson, validate } from "@/server/http";
import { audit, quickLoginEnabled, quickLoginUser } from "@/server/users";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const QuickSchema = z.object({ email: z.string().trim().max(200) });

/** Dev only: sign in as one of the sample accounts without a password. 404 in production builds. */
export async function POST(req: Request) {
  if (!quickLoginEnabled()) return apiError(404, "not found");
  const v = validate(QuickSchema, await readJson(req));
  if ("response" in v) return v.response;
  const user = await quickLoginUser(v.data.email);
  if (!user) return apiError(403, "only the sample accounts can sign in this way");
  const token = await createSessionToken(user.id, user.role);
  await audit({ id: user.id, name: user.name }, "user.sign_in_quick", "user", user.id);
  return Response.json(
    { ok: true, role: user.role, name: user.name, home: homeFor(user.role) },
    { headers: { "set-cookie": sessionCookie(req, token), "cache-control": "no-store" } },
  );
}
