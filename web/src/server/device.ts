import { timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { publish } from "@/lib/bus";
import type { Heartbeat, Live, Measurement, MeasurementAck, Scan, ScanFound, ScanUnknown } from "@/contracts/device";
import { expectedWeight, flagUnknownTag, openTodayVisit, pctChange, weightStatus } from "./clinic";
import { audit } from "./users";

/** Parse DEVICE_KEYS ("id:key,id:key") into a map. */
export function deviceKeys(raw = process.env.DEVICE_KEYS ?? ""): Map<string, string> {
  const m = new Map<string, string>();
  for (const pair of raw.split(",")) {
    const i = pair.indexOf(":");
    if (i <= 0) continue;
    const id = pair.slice(0, i).trim();
    const key = pair.slice(i + 1).trim();
    if (id && key) m.set(id, key);
  }
  return m;
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) {
    timingSafeEqual(ab, ab); // keep timing roughly constant
    return false;
  }
  return timingSafeEqual(ab, bb);
}

/** True when the X-Device-Key header matches the key configured for the body's device_id. */
export function deviceKeyOk(req: Request, body: unknown): boolean {
  const key = req.headers.get("x-device-key");
  if (!key) return false;
  const id = body && typeof body === "object" ? (body as { device_id?: unknown }).device_id : undefined;
  if (typeof id !== "string") return false;
  const expected = deviceKeys().get(id);
  if (!expected) return false;
  return safeEqual(key, expected);
}

export async function recordHeartbeat(h: Heartbeat): Promise<string> {
  const db = getDb();
  const now = new Date().toISOString();
  const row = { last_seen: now, ip: h.ip, rssi: h.rssi, fw_version: h.fw_version, parts_json: JSON.stringify(h.parts), state: h.state };
  await db.insert(schema.devices).values({ id: h.device_id, ...row }).onConflictDoUpdate({ target: schema.devices.id, set: row });
  publish({ type: "heartbeat", device_id: h.device_id, online: true, rssi: h.rssi, parts: h.parts, state: h.state, at: now });
  return now;
}

export function relayLive(l: Live): void {
  publish({ type: "live", ...l });
}

export type ScanResult = { status: 200; body: ScanFound } | { status: 404; body: ScanUnknown };

export async function handleScan(s: Scan): Promise<ScanResult> {
  const db = getDb();
  const now = new Date();
  const at = now.toISOString();
  let newFlag = false;
  let newVisit = false;
  const result = await db.transaction(async (tx): Promise<ScanResult> => {
    const [tag] = await tx.select().from(schema.tags).where(eq(schema.tags.uid, s.uid));
    const pet = tag?.pet_id != null ? (await tx.select().from(schema.pets).where(eq(schema.pets.id, tag.pet_id)))[0] : undefined;
    // onConflictDoNothing: two scans of a new tag at once must not fail on the primary key.
    if (!tag) await tx.insert(schema.tags).values({ uid: s.uid, pet_id: null, first_seen_at: at }).onConflictDoNothing();
    await tx.insert(schema.scanEvents).values({ device_id: s.device_id, uid: s.uid, matched_pet_id: pet?.id ?? null, at });
    if (!pet) {
      newFlag = (await flagUnknownTag(tx, s.uid, s.device_id, at)) !== null;
      return { status: 404, body: { unknown: true, uid: s.uid } };
    }
    const visit = await openTodayVisit(tx, pet.id, now);
    newVisit = visit.created;
    return { status: 200, body: { pet_id: pet.id, name: pet.name, species: pet.species, visit_id: visit.id, last_weight_kg: await expectedWeight(tx, pet.id, visit.id) } };
  });
  publish({ type: "scan", device_id: s.device_id, uid: s.uid, pet: result.status === 200 ? result.body : null, at });
  if (newFlag) {
    await audit(null, "flag.unknown_tag", "tag", s.uid, `scanned on ${s.device_id}`);
    publish({ type: "changed", scope: "flags", at });
  }
  if (newVisit) publish({ type: "changed", scope: "queue", at });
  return result;
}

export type SaveResult = { status: 200 | 201; body: MeasurementAck } | { status: 409; error: string };

/**
 * Store a reading. When it is more than FLAG_PCT off the pet's expected (last kept) weight it is
 * stored as "held" and a weight flag opens; the device still gets saved:true so it does not retry.
 */
export async function saveMeasurement(m: Measurement): Promise<SaveResult> {
  const db = getDb();
  const at = new Date().toISOString();
  let flag: { expected: number | null; pct: number | null } | null = null;
  let petName = "";
  const result = await db.transaction(async (tx): Promise<SaveResult> => {
    // Duplicate check first, so a retry after the visit was closed is still acknowledged.
    const [existing] = await tx.select({ id: schema.measurements.measurement_id, status: schema.measurements.save_status }).from(schema.measurements)
      .where(eq(schema.measurements.measurement_id, m.measurement_id));
    if (existing) return { status: 200, body: { saved: true, measurement_id: m.measurement_id, duplicate: true, held: existing.status === "held" } };

    const [visit] = await tx.select().from(schema.visits).where(eq(schema.visits.id, m.visit_id));
    if (!visit) return { status: 409, error: "visit not found" };
    if (visit.pet_id !== m.pet_id) return { status: 409, error: "visit belongs to another pet" };
    if (visit.status !== "open") return { status: 409, error: "visit closed" };
    petName = (await tx.select({ name: schema.pets.name }).from(schema.pets).where(eq(schema.pets.id, m.pet_id)))[0]?.name ?? "";

    const expected = await expectedWeight(tx, m.pet_id, m.visit_id);
    const pct = pctChange(m.weight_kg, expected);
    const held = weightStatus(pct) === "flag";

    await tx.insert(schema.measurements).values({
      measurement_id: m.measurement_id, pet_id: m.pet_id, visit_id: m.visit_id, device_id: m.device_id,
      weight_kg: m.weight_kg, tare_mode: m.tare_mode, captured_at: at, time_source: "server", save_status: held ? "held" : "saved",
    });
    if (held) {
      flag = { expected, pct };
      await tx.insert(schema.flags).values({
        kind: "weight", status: "open", pet_id: m.pet_id, visit_id: m.visit_id, measurement_id: m.measurement_id,
        device_id: m.device_id, reading_kg: m.weight_kg, expected_kg: expected, pct, created_at: at,
      });
    }
    return { status: 201, body: { saved: true, measurement_id: m.measurement_id, duplicate: false, held } };
  });
  if (result.status === 201) {
    publish({ type: "saved", measurement_id: m.measurement_id, pet_id: m.pet_id, visit_id: m.visit_id, weight_kg: m.weight_kg, tare_mode: m.tare_mode, held: result.body.held ?? false, at });
    publish({ type: "changed", scope: "queue", at });
    if (flag) {
      const f = flag as { expected: number | null; pct: number | null };
      await audit(null, "flag.weight", "measurement", m.measurement_id, `${petName} ${m.weight_kg} kg vs expected ${f.expected} kg (${f.pct}%)`);
      publish({ type: "changed", scope: "flags", at });
    }
  }
  return result;
}
