import { listPets, listTags } from "@/server/queries";
import { TagsClient } from "./TagsClient";

export const dynamic = "force-dynamic";

export default function TagsPage() {
  const tags = listTags();
  const pets = listPets().map((p) => ({
    id: p.id,
    name: p.name,
    species: p.species,
    assignedTagCount: p.tag_uids.length,
  }));

  return <TagsClient tags={tags} pets={pets} />;
}
