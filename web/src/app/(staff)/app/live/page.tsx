import { listDevices, listPets } from "@/server/queries";
import { currentUser } from "@/server/session";
import { dueByPet, liveQueue } from "./data";
import { LiveIntakeClient, type LiveDevice, type LivePet } from "./LiveIntakeClient";

export const dynamic = "force-dynamic";

export default async function LiveIntakePage() {
  // Everything but the due dates is independent, so it loads in one round; due dates follow from the pet list.
  const [user, petRows, deviceRows, queue] = await Promise.all([currentUser(), listPets(), listDevices(), liveQueue()]);
  const due = await dueByPet(petRows);
  const pets: LivePet[] = petRows.map((p) => ({
    id: p.id,
    name: p.name,
    species: p.species,
    breed: p.breed,
    owner_name: p.owner_name,
    photo_updated_at: p.photo_updated_at,
    tag_uids: p.tag_uids,
  }));
  const devices: LiveDevice[] = deviceRows
    // Unnamed scales read as "Scale 1", "Scale 2"… (numbered by device id), as in the Interface Guide.
    .map((d, i) => ({ id: d.id, name: d.name || `Scale ${i + 1}`, last_seen: d.last_seen, rssi: d.rssi }))
    .sort((a, b) => (b.last_seen ?? "").localeCompare(a.last_seen ?? ""));

  return (
    <LiveIntakeClient
      pets={pets}
      queue={queue}
      devices={devices}
      due={due}
      canLinkTags={user.role === "admin"}
    />
  );
}
