import { listCareItems } from "@/server/clinic";
import { CareClient, type AdminCareItem } from "./CareClient";

export const dynamic = "force-dynamic";

export default async function AdminCarePage() {
  const items: AdminCareItem[] = (await listCareItems()).map((c) => ({
    id: c.id,
    name: c.name,
    kind: c.kind,
    species: c.species,
    interval_days: c.interval_days,
    active: c.active,
  }));
  return <CareClient items={items} />;
}
