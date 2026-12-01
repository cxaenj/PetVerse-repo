import { MeasurementSchema } from "@/contracts/device";
import { deviceKeyOk, saveMeasurement } from "@/server/device";
import { apiError, json, readDeviceBody } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const r = await readDeviceBody(req, MeasurementSchema, deviceKeyOk);
  if ("response" in r) return r.response;
  const result = await saveMeasurement(r.data);
  if (result.status === 409) return apiError(409, result.error);
  return json(result.body, result.status);
}
