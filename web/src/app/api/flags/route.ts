import { listFlags, openFlagCount } from "@/server/clinic";
import { guard } from "@/server/guard";
import { json } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export type FlagPreview = {
  id: number; kind: "weight" | "unknown_tag"; created_at: string;
  pet_id: number | null; pet_name: string | null; species: "cat" | "dog" | null; photo_updated_at: string | null;
  reading_kg: number | null; expected_kg: number | null; pct: number | null; tag_uid: string | null;
};

/** Newest open flags for the bell menu (`?limit=`, 1–20, default 6) plus the total open count. */
export async function GET(req: Request) {
  const g = await guard(req);
  if ("response" in g) return g.response;
  const raw = Number(new URL(req.url).searchParams.get("limit") ?? 6);
  const limit = Number.isInteger(raw) ? Math.min(20, Math.max(1, raw)) : 6;
  const [rows, total] = await Promise.all([listFlags("open", limit), openFlagCount()]);
  const flags: FlagPreview[] = rows.map((f) => ({
    id: f.id, kind: f.kind, created_at: f.created_at,
    pet_id: f.pet_id, pet_name: f.pet_name, species: f.species, photo_updated_at: f.photo_updated_at,
    reading_kg: f.reading_kg, expected_kg: f.expected_kg, pct: f.pct, tag_uid: f.tag_uid,
  }));
  return json({ flags, total });
}
