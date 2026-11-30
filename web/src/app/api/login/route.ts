import { z } from "zod";
import { createStaffToken, passcodeMatches, sessionCookie } from "@/server/auth";
import { apiError, readJson, validate } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LoginSchema = z.object({ passcode: z.string().max(200) });

export async function POST(req: Request) {
  const v = validate(LoginSchema, await readJson(req));
  if ("response" in v) return v.response;
  if (!(await passcodeMatches(v.data.passcode))) return apiError(401, "wrong passcode");
  const token = await createStaffToken();
  return Response.json({ ok: true }, { headers: { "set-cookie": sessionCookie(req, token), "cache-control": "no-store" } });
}
