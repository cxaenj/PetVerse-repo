import { LiveSchema } from "@/contracts/device";
import { deviceKeyOk, relayLive } from "@/server/device";
import { json, readDeviceBody } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Live weight samples are relayed to the bus only, never stored. */
export async function POST(req: Request) {
  const r = await readDeviceBody(req, LiveSchema, deviceKeyOk);
  if ("response" in r) return r.response;
  relayLive(r.data);
  return json({ ok: true });
}
