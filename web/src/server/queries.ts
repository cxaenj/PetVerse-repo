import { asc, count, desc, eq, isNotNull, like, or } from "drizzle-orm";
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
export function listPets(q?: string): (PetRow & { tag_uids: string[]; last_weight_kg: number | null })[] {
  const db = getDb();
  const term = q?.trim();
  const pets = db.select().from(schema.pets)
    .where(term ? or(like(schema.pets.name, `%${term}%`), like(schema.pets.owner_name, `%${term}%`), like(schema.pets.breed, `%${term}%`)) : undefined)
    .orderBy(asc(schema.pets.name)).all();
  const tags = db.select().from(schema.tags).where(isNotNull(schema.tags.pet_id)).all();
  const weights = db.select({ pet_id: schema.measurements.pet_id, w: schema.measurements.weight_kg })
    .from(schema.measurements).orderBy(desc(schema.measurements.captured_at)).all();
  return pets.map((p) => ({
    ...p,
    tag_uids: tags.filter((t) => t.pet_id === p.id).map((t) => t.uid),
    last_weight_kg: weights.find((w) => w.pet_id === p.id)?.w ?? null,
  }));
}

/** One pet with visits (newest first), measurements (newest first) and tags; null if missing. */
export function getPet(id: number): (PetRow & { visits: VisitRow[]; measurements: MeasurementRow[]; tags: TagRow[] }) | null {
  const db = getDb();
  const pet = db.select().from(schema.pets).where(eq(schema.pets.id, id)).get();
  if (!pet) return null;
  return {
    ...pet,
    visits: db.select().from(schema.visits).where(eq(schema.visits.pet_id, id)).orderBy(desc(schema.visits.opened_at)).all(),
    measurements: db.select().from(schema.measurements).where(eq(schema.measurements.pet_id, id)).orderBy(desc(schema.measurements.captured_at)).all(),
    tags: db.select().from(schema.tags).where(eq(schema.tags.pet_id, id)).orderBy(asc(schema.tags.uid)).all(),
  };
}

export type VisitListRow = VisitRow & { pet_name: string; species: PetRow["species"]; measurement_count: number };

/** Visits newest first. `date` (YYYY-MM-DD, server local time) keeps visits opened that day. */
export function listVisits(opts: { date?: string } = {}): VisitListRow[] {
  const db = getDb();
  const counts = new Map(
    db.select({ visit_id: schema.measurements.visit_id, n: count() }).from(schema.measurements)
      .groupBy(schema.measurements.visit_id).all().map((r) => [r.visit_id, r.n]),
  );
  const rows = db.select({ v: schema.visits, pet_name: schema.pets.name, species: schema.pets.species })
    .from(schema.visits).innerJoin(schema.pets, eq(schema.pets.id, schema.visits.pet_id))
    .orderBy(desc(schema.visits.opened_at)).all();
  return rows
    .filter((r) => !opts.date || localDate(r.v.opened_at) === opts.date)
    .map((r) => ({ ...r.v, pet_name: r.pet_name, species: r.species, measurement_count: counts.get(r.v.id) ?? 0 }));
}

/** All tags with the assigned pet's name (null when unassigned). */
export function listTags(): (TagRow & { pet_name: string | null; species: PetRow["species"] | null })[] {
  return getDb().select({ t: schema.tags, pet_name: schema.pets.name, species: schema.pets.species })
    .from(schema.tags).leftJoin(schema.pets, eq(schema.pets.id, schema.tags.pet_id))
    .orderBy(asc(schema.tags.uid)).all()
    .map((r) => ({ ...r.t, pet_name: r.pet_name ?? null, species: r.species ?? null }));
}

export type Parts = { rfid: boolean; hx711: boolean; tft: boolean };

/** Devices with parsed parts and `online` = last_seen within 30 s. */
export function listDevices(now = Date.now()): (typeof schema.devices.$inferSelect & { online: boolean; parts: Parts | null })[] {
  return getDb().select().from(schema.devices).orderBy(asc(schema.devices.id)).all().map((d) => {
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
export function getPublicMetrics(): PublicMetrics {
  const db = getDb();
  const trials = db.select({ reference_kg: schema.validationTrials.reference_kg, measured_kg: schema.validationTrials.measured_kg })
    .from(schema.validationTrials).where(eq(schema.validationTrials.test_id, "T04")).all();
  const scans = db.select({ matched_pet_id: schema.scanEvents.matched_pet_id })
    .from(schema.scanEvents).innerJoin(schema.tags, eq(schema.tags.uid, schema.scanEvents.uid))
    .where(isNotNull(schema.tags.pet_id)).all();
  const saved = db.select({ n: count() }).from(schema.measurements).get()?.n ?? 0;
  return {
    mae_kg: meanAbsoluteError(trials),
    trials: trials.length,
    tag_read_pct: tagReadRate(scans.map((s) => ({ matched: s.matched_pet_id !== null })), scans.length),
    scans: scans.length,
    saved,
  };
}

/** Validation tests T01–T10 and all trials (oldest first). */
export function getValidation() {
  const db = getDb();
  return {
    tests: db.select().from(schema.validationTests).orderBy(asc(schema.validationTests.test_id)).all(),
    trials: db.select().from(schema.validationTrials).orderBy(asc(schema.validationTrials.at), asc(schema.validationTrials.id)).all(),
  };
}
