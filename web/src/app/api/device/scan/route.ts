import { ScanSchema } from "@/contracts/device";
import { deviceKeyOk, handleScan } from "@/server/device";
import { json, readDeviceBody } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const r = await readDeviceBody(req, ScanSchema, deviceKeyOk);
    if ("response" in r) return r.response;
    const result = await handleScan(r.data);
    return json(result.body, result.status);
  } catch (err: unknown) {
    console.error("API /api/device/scan error:", err);
    return json({ error: String(err && typeof err === "object" && "message" in err ? err.message : err) }, 500);
  }
}
