import { ScanSchema } from "@/contracts/device";
import { deviceKeyOk, handleScan } from "@/server/device";
import { json, readDeviceBody } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const r = await readDeviceBody(req, ScanSchema, deviceKeyOk);
  if ("response" in r) return r.response;
  const result = handleScan(r.data);
  return json(result.body, result.status);
}
