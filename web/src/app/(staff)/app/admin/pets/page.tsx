import { listPets } from "@/server/queries";
import { PetsAdminClient, type AdminPet } from "./PetsAdminClient";

export const dynamic = "force-dynamic";

export default async function AdminPetsPage() {
  const pets: AdminPet[] = (await listPets()).map((p) => ({
    id: p.id,
    name: p.name,
    species: p.species,
    breed: p.breed,
    sex: p.sex,
    birthdate: p.birthdate,
    owner_name: p.owner_name,
    owner_phone: p.owner_phone,
    notes: p.notes,
    photo_updated_at: p.photo_updated_at,
    tag_uids: p.tag_uids,
  }));
  return <PetsAdminClient pets={pets} />;
}
