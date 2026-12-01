import { isStaffRequest, unauthorized } from "@/server/auth";
import { getValidation } from "@/server/queries";
import { buildValidationCsv } from "@/server/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!(await isStaffRequest(req))) return unauthorized();
  const { trials } = await getValidation();
  const csv = buildValidationCsv(trials);
  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="petverse-validation-trials.csv"',
      "Cache-Control": "no-store",
    },
  });
}
