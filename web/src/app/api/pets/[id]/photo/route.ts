import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { isStaffRequest, unauthorized } from "@/server/auth";
import { json } from "@/server/http";
import { publish } from "@/lib/bus";
import { MAX_PHOTO_BYTES, readPhoto, removePhoto, savePhoto, sniffPhoto } from "@/server/petPhotos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

async function petIdFrom(ctx: Ctx): Promise<number | null> {
  const n = Number((await ctx.params).id);
  return Number.isInteger(n) && n > 0 ? n : null;
}

const findPet = async (id: number) =>
  (await getDb().select({ id: schema.pets.id }).from(schema.pets).where(eq(schema.pets.id, id)))[0];

/** Serve the photo. URLs carry ?v=<photo_updated_at>, so a long private cache is safe. */
export async function GET(req: Request, ctx: Ctx) {
  if (!(await isStaffRequest(req))) return unauthorized();
  const id = await petIdFrom(ctx);
  if (id === null) return json({ error: "Invalid pet ID" }, 400);
  const photo = readPhoto(id);
  if (!photo) return json({ error: "No photo" }, 404);
  return new Response(new Uint8Array(photo.bytes), {
    headers: {
      "content-type": photo.type.mime,
      "cache-control": "private, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  });
}

/** Upload or replace. Body = raw image bytes (JPEG, PNG or WebP, max 3 MB). */
export async function PUT(req: Request, ctx: Ctx) {
  if (!(await isStaffRequest(req))) return unauthorized();
  const id = await petIdFrom(ctx);
  if (id === null) return json({ error: "Invalid pet ID" }, 400);
  if (!(await findPet(id))) return json({ error: "Pet not found" }, 404);

  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_PHOTO_BYTES) return json({ error: "Photo must be 3 MB or smaller." }, 413);
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length === 0) return json({ error: "No image received." }, 400);
  if (bytes.length > MAX_PHOTO_BYTES) return json({ error: "Photo must be 3 MB or smaller." }, 413);
  const type = sniffPhoto(bytes);
  if (!type) return json({ error: "Use a JPEG, PNG or WebP image." }, 415);

  savePhoto(id, bytes, type);
  const photo_updated_at = new Date().toISOString();
  await getDb().update(schema.pets).set({ photo_updated_at }).where(eq(schema.pets.id, id));
  publish({ type: "photo", pet_id: id, photo_updated_at, at: photo_updated_at });
  return json({ photo_updated_at }, 200);
}

export async function DELETE(req: Request, ctx: Ctx) {
  if (!(await isStaffRequest(req))) return unauthorized();
  const id = await petIdFrom(ctx);
  if (id === null) return json({ error: "Invalid pet ID" }, 400);
  if (!(await findPet(id))) return json({ error: "Pet not found" }, 404);
  removePhoto(id);
  await getDb().update(schema.pets).set({ photo_updated_at: null }).where(eq(schema.pets.id, id));
  publish({ type: "photo", pet_id: id, photo_updated_at: null, at: new Date().toISOString() });
  return json({ photo_updated_at: null }, 200);
}
