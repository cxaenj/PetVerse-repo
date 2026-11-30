import { timingSafeEqual } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { publish } from "@/lib/bus";
import type { Heartbeat, Live, Measurement, MeasurementAck, Scan, ScanFound, ScanUnknown } from "@/contracts/device";
import { localDate } from "./http";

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

export function recordHeartbeat(h: Heartbeat): string {
  const db = getDb();
  const now = new Date().toISOString();
  const row = { last_seen: now, ip: h.ip, rssi: h.rssi, fw_version: h.fw_version, parts_json: JSON.stringify(h.parts), state: h.state };
  db.insert(schema.devices).values({ id: h.device_id, ...row }).onConflictDoUpdate({ target: schema.devices.id, set: row }).run();
  publish({ type: "heartbeat", device_id: h.device_id, online: true, rssi: h.rssi, parts: h.parts, state: h.state, at: now });
  return now;
}

export function relayLive(l: Live): void {
  publish({ type: "live", ...l });
}

export type ScanResult = { status: 200; body: ScanFound } | { status: 404; body: ScanUnknown };

export function handleScan(s: Scan): ScanResult {
  const db = getDb();
  const now = new Date();
  const at = now.toISOString();
  const result = db.transaction((tx): ScanResult => {
    const tag = tx.select().from(schema.tags).where(eq(schema.tags.uid, s.uid)).get();
    const pet = tag?.pet_id != null ? tx.select().from(schema.pets).where(eq(schema.pets.id, tag.pet_id)).get() : undefined;
    if (!tag) tx.insert(schema.tags).values({ uid: s.uid, pet_id: null, first_seen_at: at }).run();
    tx.insert(schema.scanEvents).values({ device_id: s.device_id, uid: s.uid, matched_pet_id: pet?.id ?? null, at }).run();
    if (!pet) return { status: 404, body: { unknown: true, uid: s.uid } };

    const today = localDate(now);
    const open = tx.select().from(schema.visits)
      .where(and(eq(schema.visits.pet_id, pet.id), eq(schema.visits.status, "open")))
      .orderBy(desc(schema.visits.opened_at)).all()
      .find((v) => localDate(v.opened_at) === today);
    const visitId = open?.id ?? tx.insert(schema.visits).values({ pet_id: pet.id, status: "open", opened_at: at, reason: "Intake" }).returning({ id: schema.visits.id }).get().id;

    const last = tx.select({ w: schema.measurements.weight_kg }).from(schema.measurements)
      .where(eq(schema.measurements.pet_id, pet.id))
      .orderBy(desc(schema.measurements.captured_at)).limit(1).get();

    return { status: 200, body: { pet_id: pet.id, name: pet.name, species: pet.species, visit_id: visitId, last_weight_kg: last?.w ?? null } };
  });
  publish({ type: "scan", device_id: s.device_id, uid: s.uid, pet: result.status === 200 ? result.body : null, at });
  return result;
}

export type SaveResult = { status: 200 | 201; body: MeasurementAck } | { status: 409; error: string };

export function saveMeasurement(m: Measurement): SaveResult {
  const db = getDb();
  const at = new Date().toISOString();
  const result = db.transaction((tx): SaveResult => {
    // Duplicate check first, so a retry after the visit was closed is still acknowledged.
    const existing = tx.select({ id: schema.measurements.measurement_id }).from(schema.measurements)
      .where(eq(schema.measurements.measurement_id, m.measurement_id)).get();
    if (existing) return { status: 200, body: { saved: true, measurement_id: m.measurement_id, duplicate: true } };

    const visit = tx.select().from(schema.visits).where(eq(schema.visits.id, m.visit_id)).get();
    if (!visit) return { status: 409, error: "visit not found" };
    if (visit.pet_id !== m.pet_id) return { status: 409, error: "visit belongs to another pet" };
    if (visit.status !== "open") return { status: 409, error: "visit closed" };

    tx.insert(schema.measurements).values({
      measurement_id: m.measurement_id, pet_id: m.pet_id, visit_id: m.visit_id, device_id: m.device_id,
      weight_kg: m.weight_kg, tare_mode: m.tare_mode, captured_at: at, time_source: "server", save_status: "saved",
    }).run();
    return { status: 201, body: { saved: true, measurement_id: m.measurement_id, duplicate: false } };
  });
  if (result.status === 201) {
    publish({ type: "saved", measurement_id: m.measurement_id, pet_id: m.pet_id, weight_kg: m.weight_kg, tare_mode: m.tare_mode, at });
  }
  return result;
}
