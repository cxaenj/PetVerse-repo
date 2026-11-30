import { listPets } from "@/server/queries";
import { LiveIntakeClient } from "./LiveIntakeClient";

export const dynamic = "force-dynamic";

export default function LiveIntakePage() {
  const pets = listPets().map((p) => ({
    id: p.id,
    name: p.name,
    species: p.species,
    last_weight_kg: p.last_weight_kg,
    assignedTagCount: p.tag_uids.length,
  }));

  return <LiveIntakeClient pets={pets} />;
}
