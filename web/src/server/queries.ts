import { asc, count, desc, eq, ilike, isNotNull, or } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { meanAbsoluteError, tagReadRate } from "@/lib/metrics";
import { localDate } from "./http";

/** Read-side queries for staff pages and the showcase. Other work packages import only these. */

export const ONLINE_WINDOW_MS = 30_000;

export type PetRow = typeof schema.pets.$inferSelect;
export type VisitRow = typeof schema.visits.$inferSelect;
export type MeasurementRow = typeof schema.measurements.$inferSelect;
export type TagRow = typeof schema.tags.$inferSelect;

/** Pets ordered by name; `q` matches name, owner or breed (case-insensitive). */
export async function listPets(q?: string): Promise<(PetRow & { tag_uids: string[]; last_weight_kg: number | null })[]> {
  const db = getDb();
  const term = q?.trim();
  const [pets, tags, weights] = await Promise.all([
    db.select().from(schema.pets)
      .where(term ? or(ilike(schema.pets.name, `%${term}%`), ilike(schema.pets.owner_name, `%${term}%`), ilike(schema.pets.breed, `%${term}%`)) : undefined)
      .orderBy(asc(schema.pets.name)),
    db.select().from(schema.tags).where(isNotNull(schema.tags.pet_id)),
    // Only the newest reading per pet, not every reading ever taken.
    db.selectDistinctOn([schema.measurements.pet_id], { pet_id: schema.measurements.pet_id, w: schema.measurements.weight_kg })
      .from(schema.measurements).orderBy(schema.measurements.pet_id, desc(schema.measurements.captured_at)),
  ]);
  const tagsByPet = new Map<number, string[]>();
  for (const t of tags) {
    if (t.pet_id === null) continue;
    const list = tagsByPet.get(t.pet_id);
    if (list) list.push(t.uid);
    else tagsByPet.set(t.pet_id, [t.uid]);
  }
  const weightByPet = new Map(weights.map((w) => [w.pet_id, w.w]));
  return pets.map((p) => ({
    ...p,
    tag_uids: tagsByPet.get(p.id) ?? [],
    last_weight_kg: weightByPet.get(p.id) ?? null,
  }));
}

/** One pet with visits (newest first), measurements (newest first) and tags; null if missing. */
export async function getPet(id: number): Promise<(PetRow & { visits: VisitRow[]; measurements: MeasurementRow[]; tags: TagRow[] }) | null> {
  const db = getDb();
  const [[pet], visits, measurements, tags] = await Promise.all([
    db.select().from(schema.pets).where(eq(schema.pets.id, id)),
    db.select().from(schema.visits).where(eq(schema.visits.pet_id, id)).orderBy(desc(schema.visits.opened_at)),
    db.select().from(schema.measurements).where(eq(schema.measurements.pet_id, id)).orderBy(desc(schema.measurements.captured_at)),
    db.select().from(schema.tags).where(eq(schema.tags.pet_id, id)).orderBy(asc(schema.tags.uid)),
  ]);
  return pet ? { ...pet, visits, measurements, tags } : null;
}

export type VisitListRow = VisitRow & { pet_name: string; species: PetRow["species"]; photo_updated_at: string | null; measurement_count: number };

/** Visits newest first. `date` (YYYY-MM-DD, server local time) keeps visits opened that day. */
export async function listVisits(opts: { date?: string } = {}): Promise<VisitListRow[]> {
  const db = getDb();
  const [countRows, rows] = await Promise.all([
    db.select({ visit_id: schema.measurements.visit_id, n: count() }).from(schema.measurements).groupBy(schema.measurements.visit_id),
    db.select({ v: schema.visits, pet_name: schema.pets.name, species: schema.pets.species, photo_updated_at: schema.pets.photo_updated_at })
      .from(schema.visits).innerJoin(schema.pets, eq(schema.pets.id, schema.visits.pet_id))
      .orderBy(desc(schema.visits.opened_at)),
  ]);
  const counts = new Map(countRows.map((r) => [r.visit_id, r.n]));
  return rows
    .filter((r) => !opts.date || localDate(r.v.opened_at) === opts.date)
    .map((r) => ({ ...r.v, pet_name: r.pet_name, species: r.species, photo_updated_at: r.photo_updated_at, measurement_count: counts.get(r.v.id) ?? 0 }));
}

/** All tags with the assigned pet's name (null when unassigned). */
export async function listTags(): Promise<(TagRow & { pet_name: string | null; species: PetRow["species"] | null; photo_updated_at: string | null })[]> {
  return (await getDb().select({ t: schema.tags, pet_name: schema.pets.name, species: schema.pets.species, photo_updated_at: schema.pets.photo_updated_at })
    .from(schema.tags).leftJoin(schema.pets, eq(schema.pets.id, schema.tags.pet_id))
    .orderBy(asc(schema.tags.uid)))
    .map((r) => ({ ...r.t, pet_name: r.pet_name ?? null, species: r.species ?? null, photo_updated_at: r.photo_updated_at ?? null }));
}

export type Parts = { rfid: boolean; hx711: boolean; tft: boolean };

/** Devices with parsed parts and `online` = last_seen within 30 s. */
export async function listDevices(now = Date.now()): Promise<(typeof schema.devices.$inferSelect & { online: boolean; parts: Parts | null })[]> {
  return (await getDb().select().from(schema.devices).orderBy(asc(schema.devices.id))).map((d) => {
    let parts: Parts | null = null;
    try { parts = d.parts_json ? (JSON.parse(d.parts_json) as Parts) : null; } catch { parts = null; }
    const seen = d.last_seen ? Date.parse(d.last_seen) : NaN;
    return { ...d, parts, online: Number.isFinite(seen) && now - seen <= ONLINE_WINDOW_MS };
  });
}

export type PublicMetrics = { mae_kg: number | null; trials: number; tag_read_pct: number | null; scans: number; saved: number };

/**
 * Showcase figures. MAE over T04 (weight accuracy) trials. Tag-read % = scans with a matched pet
 * divided by all scans of tags that are currently assigned (unknown tags are not read failures).
 */
export async function getPublicMetrics(): Promise<PublicMetrics> {
  const db = getDb();
  const [trials, scans, savedRows] = await Promise.all([
    db.select({ reference_kg: schema.validationTrials.reference_kg, measured_kg: schema.validationTrials.measured_kg })
      .from(schema.validationTrials).where(eq(schema.validationTrials.test_id, "T04")),
    db.select({ matched_pet_id: schema.scanEvents.matched_pet_id })
      .from(schema.scanEvents).innerJoin(schema.tags, eq(schema.tags.uid, schema.scanEvents.uid))
      .where(isNotNull(schema.tags.pet_id)),
    db.select({ n: count() }).from(schema.measurements),
  ]);
  const saved = savedRows[0]?.n ?? 0;
  return {
    mae_kg: meanAbsoluteError(trials),
    trials: trials.length,
    tag_read_pct: tagReadRate(scans.map((s) => ({ matched: s.matched_pet_id !== null })), scans.length),
    scans: scans.length,
    saved,
  };
}

/** Validation tests T01–T10 and all trials (oldest first). */
export async function getValidation() {
  const db = getDb();
  const [tests, trials] = await Promise.all([
    db.select().from(schema.validationTests).orderBy(asc(schema.validationTests.test_id)),
    db.select().from(schema.validationTrials).orderBy(asc(schema.validationTrials.at), asc(schema.validationTrials.id)),
  ]);
  return { tests, trials };
}
