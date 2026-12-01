import { listPets } from "@/server/queries";
import { PetsClient } from "./PetsClient";

export const dynamic = "force-dynamic";

export default async function PetsPage() {
  const pets = await listPets();
  return <PetsClient initialPets={pets} />;
}
