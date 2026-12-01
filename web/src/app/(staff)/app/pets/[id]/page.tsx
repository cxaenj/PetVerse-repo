import { notFound } from "next/navigation";
import { getPet } from "@/server/queries";
import { careHistory, petDue } from "@/server/clinic";
import { currentUser } from "@/server/session";
import { PetDetailClient, type ProfileVisit } from "./PetDetailClient";

export const dynamic = "force-dynamic";

export default async function PetDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const petId = Number(id);
  if (!Number.isInteger(petId) || petId <= 0) notFound();

  // All four loads are independent: one round of queries instead of four in a row.
  const [user, pet, careRows, dueRows] = await Promise.all([currentUser(), getPet(petId), careHistory(petId), petDue(petId)]);
  if (!pet) notFound();

  // The kept reading per visit: the latest "saved" one (held and discarded readings are not part of the record).
  const kept = new Map<number, { weight_kg: number; captured_at: string }>();
  for (const m of pet.measurements) {
    if (m.save_status !== "saved") continue;
    const cur = kept.get(m.visit_id);
    if (!cur || m.captured_at > cur.captured_at) kept.set(m.visit_id, { weight_kg: m.weight_kg, captured_at: m.captured_at });
  }
  const held = new Set(pet.measurements.filter((m) => m.save_status === "held").map((m) => m.visit_id));

  const visits: ProfileVisit[] = pet.visits.map((v) => ({
    id: v.id,
    opened_at: v.opened_at,
    reason: v.reason,
    diagnosis: v.diagnosis,
    stage: v.stage,
    weight_kg: kept.get(v.id)?.weight_kg ?? null,
    held: !kept.has(v.id) && held.has(v.id),
  }));

  const points = pet.visits
    .filter((v) => kept.has(v.id))
    .map((v) => ({ id: v.id, at: kept.get(v.id)!.captured_at, weight_kg: kept.get(v.id)!.weight_kg }))
    .sort((a, b) => a.at.localeCompare(b.at));

  const tag = pet.tags.find((t) => !t.lost_at) ?? null;

  return (
    <PetDetailClient
      pet={{
        id: pet.id,
        name: pet.name,
        species: pet.species,
        breed: pet.breed,
        sex: pet.sex,
        birthdate: pet.birthdate,
        owner_name: pet.owner_name,
        owner_phone: pet.owner_phone,
        notes: pet.notes,
        photo_updated_at: pet.photo_updated_at,
      }}
      tagUid={tag?.uid ?? null}
      visits={visits}
      points={points}
      care={careRows.map((r) => ({
        id: r.id,
        item_name: r.item_name,
        kind: r.kind,
        given_at: r.given_at,
        given_by_name: r.given_by_name,
        next_due_at: r.next_due_at,
        visit_id: r.visit_id,
      }))}
      due={dueRows.map((d) => ({
        item_id: d.item.id,
        item_name: d.item.name,
        kind: d.item.kind,
        last_given_at: d.last_given_at,
        next_due_at: d.next_due_at,
        status: d.status,
      }))}
      isAdmin={user.role === "admin"}
    />
  );
}
