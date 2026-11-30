import { notFound } from "next/navigation";
import { getPet } from "@/server/queries";
import { PetDetailClient } from "./PetDetailClient";

export const dynamic = "force-dynamic";

export default async function PetDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const petId = Number(id);
  if (!Number.isInteger(petId) || petId <= 0) notFound();

  const pet = getPet(petId);
  if (!pet) notFound();

  return <PetDetailClient pet={pet} />;
}
