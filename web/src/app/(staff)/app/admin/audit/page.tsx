import { listAudit } from "@/server/users";
import { AuditClient, type AuditRow } from "./AuditClient";

export const dynamic = "force-dynamic";

const LIMIT = 300;

export default async function AdminAuditPage() {
  const rows: AuditRow[] = (await listAudit(LIMIT)).map((r) => ({
    id: r.id,
    at: r.at,
    user_name: r.user_name,
    action: r.action,
    entity: r.entity,
    entity_id: r.entity_id,
    detail: r.detail,
  }));
  return <AuditClient rows={rows} limit={LIMIT} />;
}
