import { computeValidationSummary } from "@/server/validation";
import { ValidationClient } from "./ValidationClient";

export const dynamic = "force-dynamic";

export default function ValidationPage() {
  const data = computeValidationSummary();
  return <ValidationClient tests={data.tests} trials={data.trials} metrics={data.metrics} />;
}
