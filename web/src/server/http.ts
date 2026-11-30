import type { ZodType } from "zod";
import type { ApiError } from "@/contracts/device";

export function json<T>(body: T, status = 200): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

export const apiError = (status: number, error: string) => json<ApiError>({ error }, status);

/** Read the request body as JSON; null if it is not valid JSON. */
export async function readJson(req: Request): Promise<unknown | null> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

function cleanIssueMessage(issue?: { path?: readonly PropertyKey[]; message?: string }): string {
  if (!issue) return "invalid body";
  const path = (issue.path ?? []).join(".");
  const msg = issue.message ?? "invalid body";
  if (msg.includes("Invalid input:") || msg.includes("expected ") || msg.includes("received null")) {
    const fieldName = path ? path.replace(/_/g, " ") : "field";
    return `Invalid value for ${fieldName}.`;
  }
  return path.length ? `${path}: ${msg}` : msg;
}

/** Validate with a Zod schema; returns data or a 400 Response. */
export function validate<T>(schema: ZodType<T>, body: unknown): { data: T } | { response: Response } {
  const r = schema.safeParse(body);
  if (r.success) return { data: r.data };
  const issue = r.error.issues[0];
  return { response: apiError(400, cleanIssueMessage(issue)) };
}

/** Shared preamble for device endpoints: JSON body, device key for its device_id, then schema. */
export async function readDeviceBody<T>(
  req: Request,
  schema: ZodType<T>,
  keyOk: (req: Request, body: unknown) => boolean,
): Promise<{ data: T } | { response: Response }> {
  const body = await readJson(req);
  if (body === null) return { response: apiError(400, "invalid JSON") };
  if (!keyOk(req, body)) return { response: apiError(401, "bad or missing device key") };
  return validate(schema, body);
}

/** Local calendar date (YYYY-MM-DD) of a Date or ISO string. */
export function localDate(d: Date | string = new Date()): string {
  const x = typeof d === "string" ? new Date(d) : d;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`;
}
