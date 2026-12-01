import { listFlags } from "@/server/clinic";
import { listPets } from "@/server/queries";
import { FlagsClient } from "./FlagsClient";

export const dynamic = "force-dynamic";

export default async function FlagsPage() {
  const [allPets, open, resolved] = await Promise.all([listPets(), listFlags("open"), listFlags("resolved")]);
  const pets = allPets.map((p) => ({ id: p.id, name: p.name, species: p.species, owner_name: p.owner_name }));
  return <FlagsClient open={open} resolved={resolved} pets={pets} />;
}
