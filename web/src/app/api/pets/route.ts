import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { guard } from "@/server/guard";
import { audit } from "@/server/users";
import { publish } from "@/lib/bus";
import { json, readJson, validate } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CreatePetSchema = z.object({
  name: z.string().trim().min(1, "Pet name is required").max(80, "Name cannot exceed 80 characters"),
  species: z.enum(["cat", "dog"]),
  breed: z.string().trim().max(80, "Breed cannot exceed 80 characters").nullish().transform((v) => v || null),
  sex: z.enum(["male", "female", "unknown"]).nullish().transform((v) => v || "unknown"),
  birthdate: z.string().trim().max(30).nullish().transform((v) => v || null),
  owner_name: z.string().trim().max(80, "Owner name cannot exceed 80 characters").nullish().transform((v) => v || ""),
  owner_phone: z.string().trim().max(40, "Owner phone cannot exceed 40 characters").nullish().transform((v) => v || null),
  notes: z.string().trim().max(500, "Notes cannot exceed 500 characters").nullish().transform((v) => v || null),
});

export async function POST(req: Request) {
  const g = await guard(req);
  if ("response" in g) return g.response;
  const v = validate(CreatePetSchema, await readJson(req));
  if ("response" in v) return v.response;
  const d = v.data;

  const [row] = await getDb()
    .insert(schema.pets)
    .values({
      name: d.name,
      species: d.species,
      breed: d.breed,
      sex: d.sex,
      birthdate: d.birthdate,
      owner_name: d.owner_name,
      owner_phone: d.owner_phone,
      notes: d.notes,
      created_at: new Date().toISOString(),
    })
    .returning();

  await audit(g.user, "pet.create", "pet", row.id, `${row.name} (${row.owner_name})`);
  publish({ type: "changed", scope: "pets", at: new Date().toISOString() });
  return json(row, 201);
}
