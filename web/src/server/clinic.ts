import { and, asc, count, desc, eq, gte, inArray, lt, ne } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db/client";
import { publish } from "@/lib/bus";
import { localDate } from "./http";
import { audit, type Actor } from "./users";

/**
 * Clinic workflow on top of the scale data: vet queue, weight flags, care schedules and the due list.
 * Every write records an audit entry and publishes a "changed" bus event so open pages refresh.
 */

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
type Q = DB | Tx;

/** A reading further than this from the expected weight is held for checking. */
export const FLAG_PCT = 20;
/** A reading this far from the expected weight gets the amber "weight watch" badge. */
export const WATCH_PCT = 10;
/** "Due soon" window on the pet profile. */
export const DUE_SOON_DAYS = 30;

const DAY_MS = 86_400_000;

export type WeightStatus = "first" | "normal" | "watch" | "flag";

export function pctChange(weight: number, expected: number | null): number | null {
  if (expected === null || expected <= 0) return null;
  return Math.round(((weight - expected) / expected) * 1000) / 10;
}

export function weightStatus(pct: number | null): WeightStatus {
  if (pct === null) return "first";
  const a = Math.abs(pct);
  if (a > FLAG_PCT) return "flag";
  if (a >= WATCH_PCT) return "watch";
  return "normal";
}

function changed(scope: "queue" | "flags" | "care" | "pets" | "admin") {
  publish({ type: "changed", scope, at: new Date().toISOString() });
}

/* ---------- weights ---------- */

/** The pet's last kept weight from any other visit (the "expected" weight), or null on a first visit. */
export async function expectedWeight(q: Q, petId: number, excludeVisitId?: number): Promise<number | null> {
  const rows = await q.select({ w: schema.measurements.weight_kg, visit_id: schema.measurements.visit_id })
    .from(schema.measurements)
    .where(and(eq(schema.measurements.pet_id, petId), eq(schema.measurements.save_status, "saved")))
    .orderBy(desc(schema.measurements.captured_at));
  return rows.find((r) => r.visit_id !== excludeVisitId)?.w ?? null;
}

/** Latest reading in a visit that was not discarded by a re-weigh. */
export async function visitWeight(q: Q, visitId: number) {
  const [row] = await q.select().from(schema.measurements)
    .where(and(eq(schema.measurements.visit_id, visitId), ne(schema.measurements.save_status, "discarded")))
    .orderBy(desc(schema.measurements.captured_at)).limit(1);
  return row ?? null;
}

/* ---------- visits & queue ---------- */

/** Today's open visit for the pet, or a new one at the back of today's queue. */
export async function openTodayVisit(q: Q, petId: number, at = new Date()): Promise<{ id: number; created: boolean }> {
  const today = localDate(at);
  const visits = await q.select().from(schema.visits).where(eq(schema.visits.pet_id, petId)).orderBy(desc(schema.visits.opened_at));
  const open = visits.find((v) => v.status === "open" && localDate(v.opened_at) === today);
  if (open) return { id: open.id, created: false };
  const todays = (await q.select({ opened_at: schema.visits.opened_at, queue_no: schema.visits.queue_no }).from(schema.visits))
    .filter((v) => localDate(v.opened_at) === today);
  const queueNo = Math.max(0, ...todays.map((v) => v.queue_no ?? 0)) + 1;
  const [row] = await q.insert(schema.visits).values({
    pet_id: petId, status: "open", stage: "waiting", queue_no: queueNo, opened_at: at.toISOString(), reason: null,
  }).returning({ id: schema.visits.id });
  return { id: row.id, created: true };
}

export type Stage = "waiting" | "in_consult" | "done";

export async function setStage(visitId: number, stage: Stage, actor: Actor) {
  const db = getDb();
  const [v] = await db.select().from(schema.visits).where(eq(schema.visits.id, visitId));
  if (!v) return null;
  const done = stage === "done";
  const [row] = await db.update(schema.visits).set({
    stage,
    status: done ? "closed" : "open",
    closed_at: done ? (v.closed_at ?? new Date().toISOString()) : null,
    vet_id: stage === "in_consult" && actor ? actor.id : v.vet_id,
  }).where(eq(schema.visits.id, visitId)).returning();
  await audit(actor, `visit.${stage}`, "visit", visitId);
  changed("queue");
  return row;
}

/* ---------- care schedules & due dates ---------- */

export type CareItem = typeof schema.careItems.$inferSelect;
export type DueStatus = "overdue" | "due_soon" | "up_to_date" | "none";

export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(iso) + days * DAY_MS).toISOString();
}

export function dueStatus(nextDue: string | null, now = Date.now(), soonDays = DUE_SOON_DAYS): DueStatus {
  if (!nextDue) return "none";
  const t = Date.parse(nextDue);
  if (t < now) return "overdue";
  if (t - now <= soonDays * DAY_MS) return "due_soon";
  return "up_to_date";
}

const appliesTo = (item: CareItem, species: "cat" | "dog") => item.species === "both" || item.species === species;

export async function listCareItems(includeInactive = true): Promise<CareItem[]> {
  const db = getDb();
  return db.select().from(schema.careItems)
    .where(includeInactive ? undefined : eq(schema.careItems.active, true))
    .orderBy(asc(schema.careItems.kind), asc(schema.careItems.name));
}

export type PetDue = { item: CareItem; last_given_at: string | null; next_due_at: string | null; status: DueStatus };

const DUE_ORDER: Record<DueStatus, number> = { overdue: 0, due_soon: 1, up_to_date: 2, none: 3 };

type DueRecord = { pet_id: number; item_id: number; given_at: string; next_due_at: string };

/** Pure: one row per item that applies to the species, from the pet's latest record of it. `records` newest first. */
function buildDue(items: CareItem[], records: DueRecord[], species: "cat" | "dog", now: number): PetDue[] {
  const latest = new Map<number, DueRecord>();
  for (const r of records) if (!latest.has(r.item_id)) latest.set(r.item_id, r);
  return items.filter((i) => appliesTo(i, species)).map((item) => {
    const last = latest.get(item.id) ?? null;
    return { item, last_given_at: last?.given_at ?? null, next_due_at: last?.next_due_at ?? null, status: dueStatus(last?.next_due_at ?? null, now) };
  }).sort((a, b) => DUE_ORDER[a.status] - DUE_ORDER[b.status] || (a.next_due_at ?? "").localeCompare(b.next_due_at ?? ""));
}

/**
 * Due rows for many pets in two queries (care items + their care records), instead of three per pet.
 * Pass `allPets` when `pets` is every pet, so the records query needs no id list.
 */
export async function dueForPets(
  pets: { id: number; species: "cat" | "dog" }[],
  now = Date.now(),
  allPets = false,
): Promise<Map<number, PetDue[]>> {
  const out = new Map<number, PetDue[]>();
  if (pets.length === 0) return out;
  const db = getDb();
  const ids = pets.map((p) => p.id);
  const [items, records] = await Promise.all([
    listCareItems(false),
    db.select({ pet_id: schema.careRecords.pet_id, item_id: schema.careRecords.item_id, given_at: schema.careRecords.given_at, next_due_at: schema.careRecords.next_due_at })
      .from(schema.careRecords)
      .where(allPets ? undefined : inArray(schema.careRecords.pet_id, ids))
      .orderBy(desc(schema.careRecords.given_at)),
  ]);
  const byPet = new Map<number, DueRecord[]>();
  for (const r of records) {
    const list = byPet.get(r.pet_id);
    if (list) list.push(r);
    else byPet.set(r.pet_id, [r]);
  }
  for (const p of pets) out.set(p.id, buildDue(items, byPet.get(p.id) ?? [], p.species, now));
  return out;
}

/** One row per active care item that applies to the pet's species, from its latest record. */
export async function petDue(petId: number, now = Date.now()): Promise<PetDue[]> {
  const db = getDb();
  const [[pet], items, records] = await Promise.all([
    db.select({ species: schema.pets.species }).from(schema.pets).where(eq(schema.pets.id, petId)),
    listCareItems(false),
    db.select({ pet_id: schema.careRecords.pet_id, item_id: schema.careRecords.item_id, given_at: schema.careRecords.given_at, next_due_at: schema.careRecords.next_due_at })
      .from(schema.careRecords).where(eq(schema.careRecords.pet_id, petId)).orderBy(desc(schema.careRecords.given_at)),
  ]);
  return pet ? buildDue(items, records, pet.species, now) : [];
}

export type CareHistoryRow = typeof schema.careRecords.$inferSelect & { item_name: string; kind: "vaccine" | "test"; given_by_name: string | null };

export async function careHistory(petId: number): Promise<CareHistoryRow[]> {
  return (await getDb().select({ r: schema.careRecords, item_name: schema.careItems.name, kind: schema.careItems.kind, given_by_name: schema.users.name })
    .from(schema.careRecords)
    .innerJoin(schema.careItems, eq(schema.careItems.id, schema.careRecords.item_id))
    .leftJoin(schema.users, eq(schema.users.id, schema.careRecords.given_by))
    .where(eq(schema.careRecords.pet_id, petId))
    .orderBy(desc(schema.careRecords.given_at)))
    .map((x) => ({ ...x.r, item_name: x.item_name, kind: x.kind, given_by_name: x.given_by_name ?? null }));
}

export type DueFilter = "overdue" | "7" | "30" | "all";

export type DueRow = {
  pet_id: number; pet_name: string; species: "cat" | "dog"; breed: string | null; photo_updated_at: string | null;
  owner_name: string; owner_phone: string | null;
  item_id: number; item_name: string; kind: "vaccine" | "test";
  next_due_at: string; status: Exclude<DueStatus, "none">;
};

type DuePetRow = Omit<DueRow, "status">;

/** Every pet's next due date per care item (unfiltered), from three queries in total. */
async function dueBase(species: "cat" | "dog" | undefined, now: number): Promise<DuePetRow[]> {
  const db = getDb();
  const pets = await db.select().from(schema.pets).where(species ? eq(schema.pets.species, species) : undefined);
  const dues = await dueForPets(pets, now, !species);
  const rows: DuePetRow[] = [];
  for (const p of pets) {
    for (const d of dues.get(p.id) ?? []) {
      if (!d.next_due_at || d.status === "none") continue;
      rows.push({
        pet_id: p.id, pet_name: p.name, species: p.species, breed: p.breed, photo_updated_at: p.photo_updated_at,
        owner_name: p.owner_name, owner_phone: p.owner_phone,
        item_id: d.item.id, item_name: d.item.name, kind: d.item.kind, next_due_at: d.next_due_at,
      });
    }
  }
  return rows.sort((a, b) => a.next_due_at.localeCompare(b.next_due_at));
}

/** Pure: keep the rows a filter shows and give each its status for that filter's window. */
function filterDue(rows: DuePetRow[], filter: DueFilter, now: number): DueRow[] {
  const out: DueRow[] = [];
  for (const r of rows) {
    const t = Date.parse(r.next_due_at);
    if (filter === "overdue" && t >= now) continue;
    if ((filter === "7" || filter === "30") && t - now > Number(filter) * DAY_MS) continue;
    out.push({ ...r, status: dueStatus(r.next_due_at, now, filter === "7" ? 7 : DUE_SOON_DAYS) as DueRow["status"] });
  }
  return out;
}

/**
 * Clinic-wide due list. "overdue" = past due; "7"/"30" = overdue or due within that many days;
 * "all" = every pet's next due date. Sorted soonest first.
 */
export async function dueList(opts: { filter?: DueFilter; species?: "cat" | "dog" } = {}, now = Date.now()): Promise<DueRow[]> {
  return filterDue(await dueBase(opts.species, now), opts.filter ?? "30", now);
}

/** Several filters of the due list from one load (the Due page shows a count for each tab). */
export async function dueLists<F extends DueFilter>(filters: readonly F[], species?: "cat" | "dog", now = Date.now()): Promise<Record<F, DueRow[]>> {
  const base = await dueBase(species, now);
  return Object.fromEntries(filters.map((f) => [f, filterDue(base, f, now)])) as Record<F, DueRow[]>;
}

/** Short summary for badges: e.g. { overdue: 1, due_soon: 0, first: "Rabies booster" }. */
export async function dueSummary(petId: number, now = Date.now()) {
  return summarizeDue(await petDue(petId, now));
}

function summarizeDue(due: PetDue[]) {
  const overdue = due.filter((d) => d.status === "overdue");
  const soon = due.filter((d) => d.status === "due_soon");
  const first = overdue[0] ?? soon[0] ?? null;
  return {
    overdue: overdue.length,
    due_soon: soon.length,
    label: first ? `${first.item.name} ${first.status === "overdue" ? "overdue" : "due soon"}` : null,
  };
}

export async function createCareItem(d: { name: string; kind: "vaccine" | "test"; species: "cat" | "dog" | "both"; interval_days: number }, actor: Actor) {
  const [row] = await getDb().insert(schema.careItems).values({ ...d, active: true }).returning();
  await audit(actor, "care_item.create", "care_item", row.id, `${row.name}, every ${row.interval_days} days`);
  changed("care");
  return row;
}

export async function updateCareItem(id: number, d: Partial<Pick<CareItem, "name" | "kind" | "species" | "interval_days" | "active">>, actor: Actor) {
  const [row] = await getDb().update(schema.careItems).set(d).where(eq(schema.careItems.id, id)).returning();
  if (row) {
    await audit(actor, "care_item.update", "care_item", id, Object.keys(d).join(", "));
    changed("care");
  }
  return row ?? null;
}

/* ---------- visit record ---------- */

export async function getVisitRecord(visitId: number) {
  const db = getDb();
  const [visit] = await db.select().from(schema.visits).where(eq(schema.visits.id, visitId));
  if (!visit) return null;
  const [pet] = await db.select().from(schema.pets).where(eq(schema.pets.id, visit.pet_id));
  const [weight, expected, history, vetRows, tags, items, due] = await Promise.all([
    visitWeight(db, visitId),
    expectedWeight(db, pet.id, visitId),
    careHistory(pet.id),
    visit.vet_id ? db.select({ name: schema.users.name }).from(schema.users).where(eq(schema.users.id, visit.vet_id)) : Promise.resolve([]),
    db.select().from(schema.tags).where(eq(schema.tags.pet_id, pet.id)),
    listCareItems(false),
    petDue(pet.id),
  ]);
  const pct = weight ? pctChange(weight.weight_kg, expected) : null;
  const given = history.filter((r) => r.visit_id === visitId);
  const vet = vetRows[0] ?? null;
  const tag = tags.find((t) => !t.lost_at) ?? null;
  return {
    visit, pet, tag_uid: tag?.uid ?? null, vet_name: vet?.name ?? null,
    weight: weight ? { measurement_id: weight.measurement_id, weight_kg: weight.weight_kg, captured_at: weight.captured_at, save_status: weight.save_status } : null,
    expected_kg: expected, pct, weight_status: weight ? weightStatus(pct) : null,
    given,
    items: items.filter((i) => appliesTo(i, pet.species)),
    due,
  };
}

export type VisitSave = { reason?: string | null; notes?: string | null; diagnosis?: string | null; give?: number[]; remove?: number[] };

/** Save the visit form. `give` = care item ids given today (adds a record each); `remove` = care record ids to undo. */
export async function saveVisitRecord(visitId: number, d: VisitSave, actor: Actor, markDone = false) {
  const db = getDb();
  const [visit] = await db.select().from(schema.visits).where(eq(schema.visits.id, visitId));
  if (!visit) return null;
  const [pet] = await db.select().from(schema.pets).where(eq(schema.pets.id, visit.pet_id));
  const now = new Date().toISOString();
  await db.transaction(async (tx) => {
    const set: Partial<typeof schema.visits.$inferInsert> = {};
    if (d.reason !== undefined) set.reason = d.reason;
    if (d.notes !== undefined) set.notes = d.notes;
    if (d.diagnosis !== undefined) set.diagnosis = d.diagnosis;
    if (markDone) Object.assign(set, { stage: "done", status: "closed", closed_at: visit.closed_at ?? now });
    if (actor && !visit.vet_id) set.vet_id = actor.id;
    if (Object.keys(set).length) await tx.update(schema.visits).set(set).where(eq(schema.visits.id, visitId));

    if (d.remove?.length) {
      await tx.delete(schema.careRecords).where(and(eq(schema.careRecords.visit_id, visitId), inArray(schema.careRecords.id, d.remove)));
    }
    const already = new Set((await tx.select({ item_id: schema.careRecords.item_id }).from(schema.careRecords)
      .where(eq(schema.careRecords.visit_id, visitId))).map((r) => r.item_id));
    for (const itemId of new Set(d.give ?? [])) {
      if (already.has(itemId)) continue;
      const [item] = await tx.select().from(schema.careItems).where(eq(schema.careItems.id, itemId));
      if (!item || !appliesTo(item, pet.species)) continue;
      await tx.insert(schema.careRecords).values({
        pet_id: pet.id, item_id: itemId, visit_id: visitId, given_at: now, next_due_at: addDays(now, item.interval_days), given_by: actor?.id ?? null,
      });
    }
  });
  const given = d.give?.length ? `, gave ${d.give.length} item(s)` : "";
  await audit(actor, markDone ? "visit.done" : "visit.save", "visit", visitId, `${pet.name}${given}`);
  changed("queue");
  if (d.give?.length || d.remove?.length) changed("care");
  return await getVisitRecord(visitId);
}

/* ---------- vet queue ---------- */

export type QueueRow = {
  visit_id: number; queue_no: number | null; stage: Stage; opened_at: string;
  pet_id: number; pet_name: string; species: "cat" | "dog"; breed: string | null; photo_updated_at: string | null; owner_name: string;
  weight_kg: number | null; expected_kg: number | null; pct: number | null; weight_status: WeightStatus | null;
  held: boolean; open_flag_id: number | null;
  /** The current reading, so Live Intake can act on it. */
  measurement_id: string | null; captured_at: string | null;
  due: { overdue: number; due_soon: number; label: string | null };
};

/**
 * SQL pre-filter for "opened on this local day": the day padded by a day on each side, so a stored
 * timestamp in another offset is never missed. The exact day is still checked with localDate().
 */
function dayWindow(date: string): [string, string] {
  const [y, m, d] = date.split("-").map(Number);
  return [new Date(y, m - 1, d - 1).toISOString(), new Date(y, m - 1, d + 2).toISOString()];
}

/** Visits opened on `date` (default today), in queue order. Six queries in total, however long the queue. */
export async function listQueue(date = localDate()): Promise<QueueRow[]> {
  const db = getDb();
  const [from, to] = dayWindow(date);
  const rows = (await db.select({ v: schema.visits, p: schema.pets }).from(schema.visits)
    .innerJoin(schema.pets, eq(schema.pets.id, schema.visits.pet_id))
    .where(and(gte(schema.visits.opened_at, from), lt(schema.visits.opened_at, to)))
    .orderBy(asc(schema.visits.opened_at)))
    .filter((r) => localDate(r.v.opened_at) === date);
  if (rows.length === 0) return [];

  const visitIds = rows.map((r) => r.v.id);
  const petIds = [...new Set(rows.map((r) => r.p.id))];
  const [openFlags, readings, kept, dues] = await Promise.all([
    db.select({ id: schema.flags.id, visit_id: schema.flags.visit_id }).from(schema.flags)
      .where(and(eq(schema.flags.status, "open"), eq(schema.flags.kind, "weight"), inArray(schema.flags.visit_id, visitIds))),
    // Current reading per visit: newest that was not discarded by a re-weigh (as visitWeight()).
    db.select().from(schema.measurements)
      .where(and(inArray(schema.measurements.visit_id, visitIds), ne(schema.measurements.save_status, "discarded")))
      .orderBy(desc(schema.measurements.captured_at)),
    // Expected weight per pet: newest saved reading from another visit (as expectedWeight()).
    db.select({ pet_id: schema.measurements.pet_id, visit_id: schema.measurements.visit_id, w: schema.measurements.weight_kg })
      .from(schema.measurements)
      .where(and(inArray(schema.measurements.pet_id, petIds), eq(schema.measurements.save_status, "saved")))
      .orderBy(desc(schema.measurements.captured_at)),
    dueForPets(rows.map((r) => r.p)),
  ]);

  const readingByVisit = new Map<number, (typeof readings)[number]>();
  for (const m of readings) if (!readingByVisit.has(m.visit_id)) readingByVisit.set(m.visit_id, m);
  const keptByPet = new Map<number, (typeof kept)[number][]>();
  for (const k of kept) {
    const list = keptByPet.get(k.pet_id);
    if (list) list.push(k);
    else keptByPet.set(k.pet_id, [k]);
  }
  const flagByVisit = new Map<number, number>();
  for (const f of openFlags) if (f.visit_id !== null && !flagByVisit.has(f.visit_id)) flagByVisit.set(f.visit_id, f.id);

  return rows.map(({ v, p }, i) => {
    const w = readingByVisit.get(v.id) ?? null;
    const expected = keptByPet.get(p.id)?.find((k) => k.visit_id !== v.id)?.w ?? null;
    const pct = w ? pctChange(w.weight_kg, expected) : null;
    return {
      visit_id: v.id, queue_no: v.queue_no ?? i + 1, stage: v.stage, opened_at: v.opened_at,
      pet_id: p.id, pet_name: p.name, species: p.species, breed: p.breed, photo_updated_at: p.photo_updated_at, owner_name: p.owner_name,
      weight_kg: w?.weight_kg ?? null, expected_kg: expected, pct, weight_status: w ? weightStatus(pct) : null,
      held: w?.save_status === "held", open_flag_id: flagByVisit.get(v.id) ?? null,
      measurement_id: w?.measurement_id ?? null, captured_at: w?.captured_at ?? null,
      due: summarizeDue(dues.get(p.id) ?? []),
    };
  });
}

/* ---------- flags ---------- */

export type FlagRow = typeof schema.flags.$inferSelect & {
  pet_name: string | null; species: "cat" | "dog" | null; photo_updated_at: string | null; resolved_by_name: string | null;
};

export async function listFlags(status: "open" | "resolved" | "all" = "all", limit = 200): Promise<FlagRow[]> {
  const db = getDb();
  return (await db.select({ f: schema.flags, pet_name: schema.pets.name, species: schema.pets.species, photo_updated_at: schema.pets.photo_updated_at, resolved_by_name: schema.users.name })
    .from(schema.flags)
    .leftJoin(schema.pets, eq(schema.pets.id, schema.flags.pet_id))
    .leftJoin(schema.users, eq(schema.users.id, schema.flags.resolved_by))
    .where(status === "all" ? undefined : eq(schema.flags.status, status))
    .orderBy(desc(status === "resolved" ? schema.flags.resolved_at : schema.flags.created_at), desc(schema.flags.id))
    .limit(limit))
    .map((r) => ({ ...r.f, pet_name: r.pet_name ?? null, species: r.species ?? null, photo_updated_at: r.photo_updated_at ?? null, resolved_by_name: r.resolved_by_name ?? null }));
}

export const openFlagCount = async () =>
  (await getDb().select({ n: count() }).from(schema.flags).where(eq(schema.flags.status, "open")))[0]?.n ?? 0;

/** Called by the scan handler for a tag no pet owns. One open flag per tag. */
export async function flagUnknownTag(tx: Tx, uid: string, deviceId: string, at: string): Promise<number | null> {
  const [existing] = await tx.select({ id: schema.flags.id }).from(schema.flags)
    .where(and(eq(schema.flags.kind, "unknown_tag"), eq(schema.flags.status, "open"), eq(schema.flags.tag_uid, uid)));
  if (existing) return null;
  const [row] = await tx.insert(schema.flags).values({ kind: "unknown_tag", status: "open", tag_uid: uid, device_id: deviceId, created_at: at })
    .returning({ id: schema.flags.id });
  return row.id;
}

export type ReadingAction = { action: "confirm" } | { action: "reweigh" } | { action: "reassign"; pet_id: number };
export type ActionResult = { ok: true } | { ok: false; status: 404 | 409; error: string };

/**
 * Confirm, re-weigh or reassign a reading (Live intake buttons and weight flags).
 * Confirm keeps it; re-weigh discards it so the scale can save again; reassign moves it to another
 * pet's visit for today. Any open weight flag on the reading is resolved with the same outcome.
 */
export async function actOnReading(measurementId: string, a: ReadingAction, actor: Actor): Promise<ActionResult> {
  const db = getDb();
  const [m] = await db.select().from(schema.measurements).where(eq(schema.measurements.measurement_id, measurementId));
  if (!m) return { ok: false, status: 404, error: "reading not found" };
  if (m.save_status === "discarded") return { ok: false, status: 409, error: "reading was already discarded" };
  const [fromPet] = await db.select({ name: schema.pets.name }).from(schema.pets).where(eq(schema.pets.id, m.pet_id));
  const now = new Date().toISOString();
  let note: string | null = null;

  const res = await db.transaction(async (tx): Promise<ActionResult> => {
    if (a.action === "confirm") {
      await tx.update(schema.measurements).set({ save_status: "saved" }).where(eq(schema.measurements.measurement_id, measurementId));
    } else if (a.action === "reweigh") {
      await tx.update(schema.measurements).set({ save_status: "discarded" }).where(eq(schema.measurements.measurement_id, measurementId));
      // Let the scale save a fresh reading into the same visit.
      await tx.update(schema.visits).set({ status: "open", stage: "waiting", closed_at: null }).where(eq(schema.visits.id, m.visit_id));
    } else {
      if (a.pet_id === m.pet_id) return { ok: false, status: 409, error: "reading already belongs to this pet" };
      const [target] = await tx.select().from(schema.pets).where(eq(schema.pets.id, a.pet_id));
      if (!target) return { ok: false, status: 404, error: "pet not found" };
      const visit = await openTodayVisit(tx, target.id);
      const expected = await expectedWeight(tx, target.id, visit.id);
      const held = weightStatus(pctChange(m.weight_kg, expected)) === "flag";
      await tx.update(schema.measurements).set({ pet_id: target.id, visit_id: visit.id, save_status: held ? "held" : "saved" })
        .where(eq(schema.measurements.measurement_id, measurementId));
      // The wrong pet's visit was only opened by the mistaken tap: drop it if nothing else is in it.
      const left = await tx.select({ id: schema.measurements.measurement_id }).from(schema.measurements).where(eq(schema.measurements.visit_id, m.visit_id));
      const cares = await tx.select({ id: schema.careRecords.id }).from(schema.careRecords).where(eq(schema.careRecords.visit_id, m.visit_id));
      const [v] = await tx.select().from(schema.visits).where(eq(schema.visits.id, m.visit_id));
      if (v && left.length === 0 && cares.length === 0 && !v.notes && !v.diagnosis) {
        await tx.update(schema.flags).set({ visit_id: null }).where(eq(schema.flags.visit_id, m.visit_id));
        await tx.delete(schema.visits).where(eq(schema.visits.id, m.visit_id));
      }
      note = `moved from ${fromPet?.name ?? "?"} to ${target.name}`;
      if (held) {
        await tx.insert(schema.flags).values({
          kind: "weight", status: "open", pet_id: target.id, visit_id: visit.id, measurement_id: measurementId, device_id: m.device_id,
          reading_kg: m.weight_kg, expected_kg: expected, pct: pctChange(m.weight_kg, expected), created_at: now,
        });
      }
    }
    const resolution = a.action === "confirm" ? "confirmed" : a.action === "reweigh" ? "reweighed" : "reassigned";
    await tx.update(schema.flags).set({ status: "resolved", resolution, resolved_by: actor?.id ?? null, resolved_at: now, resolution_note: note })
      .where(and(eq(schema.flags.measurement_id, measurementId), eq(schema.flags.status, "open"), eq(schema.flags.kind, "weight"),
        a.action === "reassign" ? eq(schema.flags.pet_id, m.pet_id) : undefined));
    return { ok: true };
  });
  if (res.ok) {
    await audit(actor, `reading.${a.action}`, "measurement", measurementId, `${m.weight_kg} kg${note ? `, ${note}` : ` for ${fromPet?.name ?? "?"}`}`);
    changed("flags");
    changed("queue");
  }
  return res;
}

/** Resolve a flag by id. Weight flags take a reading action; unknown-tag flags link the tag to a pet or dismiss. */
export async function resolveFlag(
  flagId: number,
  a: ReadingAction | { action: "link"; pet_id: number } | { action: "dismiss" },
  actor: Actor,
): Promise<ActionResult> {
  const db = getDb();
  const [f] = await db.select().from(schema.flags).where(eq(schema.flags.id, flagId));
  if (!f) return { ok: false, status: 404, error: "flag not found" };
  if (f.status !== "open") return { ok: false, status: 409, error: "flag is already resolved" };
  if (f.kind === "weight") {
    if (a.action === "link") return { ok: false, status: 409, error: "weight flags cannot be linked" };
    if (a.action === "dismiss") return await actOnReading(f.measurement_id!, { action: "confirm" }, actor);
    return await actOnReading(f.measurement_id!, a, actor);
  }
  const now = new Date().toISOString();
  if (a.action === "link") {
    const [pet] = await db.select().from(schema.pets).where(eq(schema.pets.id, a.pet_id));
    if (!pet) return { ok: false, status: 404, error: "pet not found" };
    await linkTag(f.tag_uid!, pet.id, actor);
    return { ok: true };
  }
  if (a.action !== "dismiss") return { ok: false, status: 409, error: "unknown-tag flags can only be linked or dismissed" };
  await db.update(schema.flags).set({ status: "resolved", resolution: "dismissed", resolved_by: actor?.id ?? null, resolved_at: now })
    .where(eq(schema.flags.id, flagId));
  await audit(actor, "flag.dismiss", "flag", flagId, `tag ${f.tag_uid}`);
  changed("flags");
  return { ok: true };
}

/* ---------- tags ---------- */

/** Link a tag to a pet (or unlink with null). Resolves any open unknown-tag flag for it. */
export async function linkTag(uid: string, petId: number | null, actor: Actor) {
  const db = getDb();
  const now = new Date().toISOString();
  const set = { pet_id: petId, registered_at: petId === null ? null : now, lost_at: null };
  const [row] = await db.insert(schema.tags).values({ uid, ...set }).onConflictDoUpdate({ target: schema.tags.uid, set }).returning();
  let petName: string | null = null;
  if (petId !== null) {
    petName = (await db.select({ name: schema.pets.name }).from(schema.pets).where(eq(schema.pets.id, petId)))[0]?.name ?? null;
    await db.update(schema.flags).set({ status: "resolved", resolution: "linked", resolved_by: actor?.id ?? null, resolved_at: now, pet_id: petId, resolution_note: `linked to ${petName}` })
      .where(and(eq(schema.flags.kind, "unknown_tag"), eq(schema.flags.status, "open"), eq(schema.flags.tag_uid, uid)));
  }
  await audit(actor, petId === null ? "tag.unlink" : "tag.link", "tag", uid, petName ? `to ${petName}` : undefined);
  changed("flags");
  return row;
}

/** Mark a pet's tag lost and link a new one in its place. */
export async function replaceTag(oldUid: string, newUid: string, actor: Actor) {
  const db = getDb();
  const [old] = await db.select().from(schema.tags).where(eq(schema.tags.uid, oldUid));
  if (!old || old.pet_id === null) return { ok: false as const, status: 404 as const, error: "old tag is not linked to a pet" };
  if (oldUid === newUid) return { ok: false as const, status: 409 as const, error: "new tag must be different" };
  const [clash] = await db.select().from(schema.tags).where(eq(schema.tags.uid, newUid));
  if (clash?.pet_id != null && !clash.lost_at) return { ok: false as const, status: 409 as const, error: "new tag already belongs to a pet" };
  const now = new Date().toISOString();
  await db.update(schema.tags).set({ pet_id: null, lost_at: now }).where(eq(schema.tags.uid, oldUid));
  const row = await linkTag(newUid, old.pet_id, actor);
  await audit(actor, "tag.replace", "tag", newUid, `replaces lost ${oldUid}`);
  return { ok: true as const, tag: row };
}
