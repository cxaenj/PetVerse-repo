import { listPets } from "@/server/queries";
import { PetsClient } from "./PetsClient";

export const dynamic = "force-dynamic";

export default function PetsPage() {
  const pets = listPets();
  return <PetsClient initialPets={pets} />;
}
