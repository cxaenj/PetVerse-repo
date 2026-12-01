import { listPets, listTags } from "@/server/queries";
import { TagsAdminClient, type AdminTag, type TagPet } from "./TagsAdminClient";

export const dynamic = "force-dynamic";

export default async function AdminTagsPage() {
  const [tagRows, petRows] = await Promise.all([listTags(), listPets()]);
  const tags: AdminTag[] = tagRows.map((t) => ({
    uid: t.uid,
    pet_id: t.pet_id,
    pet_name: t.pet_name,
    species: t.species,
    photo_updated_at: t.photo_updated_at,
    first_seen_at: t.first_seen_at,
    registered_at: t.registered_at,
    lost_at: t.lost_at,
  }));
  const pets: TagPet[] = petRows.map((p) => ({
    id: p.id,
    name: p.name,
    species: p.species,
    owner_name: p.owner_name,
    tag_uids: p.tag_uids,
  }));
  return <TagsAdminClient tags={tags} pets={pets} />;
}
