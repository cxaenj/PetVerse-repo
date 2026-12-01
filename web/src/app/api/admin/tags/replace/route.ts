import { z } from "zod";
import { normalizeUid } from "@/lib/uid";
import { replaceTag } from "@/server/clinic";
import { guard } from "@/server/guard";
import { apiError, json, readJson, validate } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Uid = z.string().transform((v, ctx) => {
  const n = normalizeUid(v);
  if (!n) { ctx.addIssue({ code: "custom", message: "Tag ID must be 8-20 hex characters" }); return z.NEVER; }
  return n;
});
const Body = z.object({ old_uid: Uid, new_uid: Uid });

/** Replace a lost tag: the old one is marked lost, the new one is linked to the same pet. */
export async function POST(req: Request) {
  const g = await guard(req, ["admin"]);
  if ("response" in g) return g.response;
  const v = validate(Body, await readJson(req));
  if ("response" in v) return v.response;
  const r = await replaceTag(v.data.old_uid, v.data.new_uid, g.user);
  return r.ok ? json(r.tag) : apiError(r.status, r.error);
}
