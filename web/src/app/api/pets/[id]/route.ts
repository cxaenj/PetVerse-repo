import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { guard } from "@/server/guard";
import { audit } from "@/server/users";
import { publish } from "@/lib/bus";
import { json, readJson, validate } from "@/server/http";
import { getPet } from "@/server/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UpdatePetSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80, "Name cannot exceed 80 characters"),
  species: z.enum(["cat", "dog"]),
  breed: z.string().trim().max(80, "Breed cannot exceed 80 characters").nullish().transform((v) => v || null),
  sex: z.enum(["male", "female", "unknown"]).nullish().transform((v) => v || "unknown"),
  birthdate: z.string().trim().max(30).nullish().transform((v) => v || null),
  owner_name: z.string().trim().min(1, "Owner name is required").max(80, "Owner name cannot exceed 80 characters"),
  owner_phone: z.string().trim().max(40, "Owner phone cannot exceed 40 characters").nullish().transform((v) => v || null),
  notes: z.string().trim().max(500, "Notes cannot exceed 500 characters").nullish().transform((v) => v || null),
});

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const petId = Number(id);
  if (!Number.isInteger(petId) || petId <= 0) {
    return json({ error: "Invalid pet ID" }, 400);
  }

  const pet = await getPet(petId);
  if (!pet) {
    return json({ error: "Pet not found" }, 404);
  }

  return json(pet, 200);
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const g = await guard(req);
  if ("response" in g) return g.response;

  const { id } = await params;
  const petId = Number(id);
  if (!Number.isInteger(petId) || petId <= 0) {
    return json({ error: "Invalid pet ID" }, 400);
  }

  const v = validate(UpdatePetSchema, await readJson(req));
  if ("response" in v) return v.response;
  const d = v.data;

  const db = getDb();
  const [existing] = await db
    .select()
    .from(schema.pets)
    .where(eq(schema.pets.id, petId));

  if (!existing) {
    return json({ error: "Pet not found" }, 404);
  }

  const [updated] = await db
    .update(schema.pets)
    .set({
      name: d.name,
      species: d.species,
      breed: d.breed,
      sex: d.sex,
      birthdate: d.birthdate,
      owner_name: d.owner_name,
      owner_phone: d.owner_phone,
      notes: d.notes,
    })
    .where(eq(schema.pets.id, petId))
    .returning();

  await audit(g.user, "pet.update", "pet", petId, updated.name);
  publish({ type: "changed", scope: "pets", at: new Date().toISOString() });
  return json(updated, 200);
}

export async function PUT(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return PATCH(req, ctx);
}
