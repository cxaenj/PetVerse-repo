import { HeartbeatSchema } from "@/contracts/device";
import { deviceKeyOk, recordHeartbeat } from "@/server/device";
import { json, readDeviceBody } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const r = await readDeviceBody(req, HeartbeatSchema, deviceKeyOk);
  if ("response" in r) return r.response;
  const server_time = await recordHeartbeat(r.data);
  return json({ ok: true, server_time });
}
