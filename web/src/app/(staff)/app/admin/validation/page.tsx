import { computeValidationSummary } from "@/server/validation";
import { ValidationClient } from "./ValidationClient";

export const dynamic = "force-dynamic";

export default async function ValidationPage() {
  const data = await computeValidationSummary();
  return <ValidationClient tests={data.tests} trials={data.trials} metrics={data.metrics} />;
}
