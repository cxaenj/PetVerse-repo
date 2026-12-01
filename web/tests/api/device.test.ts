import { describe, it, expect, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { schema, type DB } from "@/db/client";
import { subscribe, type BusEvent } from "@/lib/bus";
import { POST as scan } from "@/app/api/device/scan/route";
import { POST as heartbeat } from "@/app/api/device/heartbeat/route";
import { POST as live } from "@/app/api/device/live/route";
import { POST as measure } from "@/app/api/measurements/route";
import { freshDb, post, DEVICE } from "./helpers";

let db: DB;
let mingming: number;
let bantay: number;
let events: BusEvent[];
let off: () => void;

beforeEach(async () => {
  ({ db, mingming, bantay } = await freshDb());
  events = [];
  off?.();
  off = subscribe((e) => events.push(e));
});

const hb = { device_id: DEVICE, fw_version: "intake-0.1.0", ip: "192.168.1.40", rssi: -58, parts: { rfid: true, hx711: true, tft: true }, state: "READY" };

async function openVisitFor(uid = "04A1B2C3") {
  const res = await scan(post("/api/device/scan", { device_id: DEVICE, uid }));
  return (await res.json()) as { visit_id: number; pet_id: number };
}

const m = (over: Record<string, unknown> = {}) => ({
  measurement_id: "petverse-01-1-1", device_id: DEVICE, weight_kg: 4.3104, tare_mode: "empty", ...over,
});

describe("device key", () => {
  it("rejects a missing key with 401", async () => {
    const res = await heartbeat(post("/api/device/heartbeat", hb, null));
    expect(res.status).toBe(401);
    expect(await res.json()).toHaveProperty("error");
  });
  it("rejects a wrong key with 401", async () => {
    const res = await scan(post("/api/device/scan", { device_id: DEVICE, uid: "04A1B2C3" }, "nope"));
    expect(res.status).toBe(401);
  });
  it("rejects another device's key with 401", async () => {
    const res = await live(post("/api/device/live", { ...hb, weight_kg: 1, stable: false, stable_count: 0, pet_id: null }, "other-key"));
    expect(res.status).toBe(401);
  });
  it("rejects a measurement with a missing key", async () => {
    const res = await measure(post("/api/measurements", m({ pet_id: 1, visit_id: 1 }), null));
    expect(res.status).toBe(401);
  });
});

describe("POST /api/device/heartbeat", () => {
  it("upserts the devices row and publishes", async () => {
    let res = await heartbeat(post("/api/device/heartbeat", hb));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(typeof body.server_time).toBe("string");
    res = await heartbeat(post("/api/device/heartbeat", { ...hb, rssi: -70, state: "WEIGHING" }));
    expect(res.status).toBe(200);
    const rows = (await db.select().from(schema.devices));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: DEVICE, rssi: -70, state: "WEIGHING", ip: "192.168.1.40", fw_version: "intake-0.1.0" });
    expect(JSON.parse(rows[0].parts_json!)).toEqual(hb.parts);
    expect(Date.now() - Date.parse(rows[0].last_seen!)).toBeLessThan(5000);
    expect(events.filter((e) => e.type === "heartbeat")).toHaveLength(2);
  });
  it("rejects a bad body with 400", async () => {
    const res = await heartbeat(post("/api/device/heartbeat", { device_id: DEVICE }));
    expect(res.status).toBe(400);
  });
  it("rejects invalid JSON with 400", async () => {
    const req = new Request("http://localhost/api/device/heartbeat", { method: "POST", headers: { "x-device-key": "test-key-01" }, body: "{" });
    expect((await heartbeat(req)).status).toBe(400);
  });
});

describe("POST /api/device/live", () => {
  it("publishes a live event and stores nothing", async () => {
    const res = await live(post("/api/device/live", { device_id: DEVICE, weight_kg: 4.31, stable: false, stable_count: 5, state: "WEIGHING", pet_id: mingming }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(events).toEqual([expect.objectContaining({ type: "live", weight_kg: 4.31, stable_count: 5 })]);
  });
  it("rejects stable_count 9 with 400", async () => {
    const res = await live(post("/api/device/live", { device_id: DEVICE, weight_kg: 4.31, stable: false, stable_count: 9, state: "WEIGHING", pet_id: null }));
    expect(res.status).toBe(400);
  });
});

describe("POST /api/device/scan", () => {
  it("normalises a lower-case UID with separators and opens today's visit", async () => {
    const res = await scan(post("/api/device/scan", { device_id: DEVICE, uid: "04:a1:b2:c3" }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ pet_id: mingming, name: "Mingming", species: "cat", last_weight_kg: null });
    const visits = (await db.select().from(schema.visits).where(eq(schema.visits.pet_id, mingming)));
    expect(visits).toHaveLength(1);
    expect(visits[0]).toMatchObject({ id: body.visit_id, status: "open" });
    const logs = (await db.select().from(schema.scanEvents));
    expect(logs).toEqual([expect.objectContaining({ uid: "04A1B2C3", matched_pet_id: mingming, device_id: DEVICE })]);
    expect(events).toEqual([
      expect.objectContaining({ type: "scan", uid: "04A1B2C3", pet: body }),
      expect.objectContaining({ type: "changed", scope: "queue" }),
    ]);
  });
  it("reuses today's open visit on a second scan", async () => {
    const a = await openVisitFor();
    const b = await openVisitFor();
    expect(b.visit_id).toBe(a.visit_id);
    expect((await db.select().from(schema.visits))).toHaveLength(1);
  });
  it("does not reuse an open visit from a previous day", async () => {
    const old = new Date(Date.now() - 3 * 86400_000).toISOString();
    const [v] = (await db.insert(schema.visits).values({ pet_id: mingming, opened_at: old }).returning());
    const a = await openVisitFor();
    expect(a.visit_id).not.toBe(v.id);
  });
  it("returns last_weight_kg from the latest measurement", async () => {
    const [v] = (await db.insert(schema.visits).values({ pet_id: mingming, status: "closed", opened_at: "2026-01-01T00:00:00.000Z", closed_at: "2026-01-01T01:00:00.000Z" }).returning());
    await db.insert(schema.measurements).values([
      { measurement_id: "old-1", pet_id: mingming, visit_id: v.id, device_id: DEVICE, weight_kg: 4.6, captured_at: "2026-01-01T00:10:00.000Z" },
      { measurement_id: "old-2", pet_id: mingming, visit_id: v.id, device_id: DEVICE, weight_kg: 4.3, captured_at: "2026-03-01T00:10:00.000Z" },
    ]);
    const res = await scan(post("/api/device/scan", { device_id: DEVICE, uid: "04A1B2C3" }));
    expect((await res.json()).last_weight_kg).toBe(4.3);
  });
  it("returns 404 for an unknown UID, logs it and adds an unassigned tag", async () => {
    const res = await scan(post("/api/device/scan", { device_id: DEVICE, uid: "0499AA11" }));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ unknown: true, uid: "0499AA11" });
    expect((await db.select().from(schema.scanEvents))).toEqual([expect.objectContaining({ uid: "0499AA11", matched_pet_id: null })]);
    expect((await db.select().from(schema.tags).where(eq(schema.tags.uid, "0499AA11")))).toEqual([expect.objectContaining({ pet_id: null })]);
    expect(events).toEqual([
      expect.objectContaining({ type: "scan", uid: "0499AA11", pet: null }),
      expect.objectContaining({ type: "changed", scope: "flags" }),
    ]);
    // a second scan of the same unknown tag does not fail on the existing tags row
    const again = await scan(post("/api/device/scan", { device_id: DEVICE, uid: "0499AA11" }));
    expect(again.status).toBe(404);
    expect((await db.select().from(schema.scanEvents))).toHaveLength(2);
  });
  it("returns 404 for a known but unassigned tag", async () => {
    await db.insert(schema.tags).values({ uid: "04F1A2B3", pet_id: null });
    const res = await scan(post("/api/device/scan", { device_id: DEVICE, uid: "04F1A2B3" }));
    expect(res.status).toBe(404);
  });
  it("rejects an invalid UID with 400", async () => {
    const res = await scan(post("/api/device/scan", { device_id: DEVICE, uid: "xyz" }));
    expect(res.status).toBe(400);
  });
});

describe("POST /api/measurements", () => {
  it("saves once and treats a repeat as a duplicate", async () => {
    const { visit_id } = await openVisitFor();
    const r1 = await measure(post("/api/measurements", m({ pet_id: mingming, visit_id })));
    expect(r1.status).toBe(201);
    expect(await r1.json()).toEqual({ saved: true, measurement_id: "petverse-01-1-1", duplicate: false, held: false });
    const r2 = await measure(post("/api/measurements", m({ pet_id: mingming, visit_id })));
    expect(r2.status).toBe(200);
    expect(await r2.json()).toEqual({ saved: true, measurement_id: "petverse-01-1-1", duplicate: true, held: false });
    const rows = (await db.select().from(schema.measurements));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ weight_kg: 4.31, time_source: "server", save_status: "saved", tare_mode: "empty" });
    expect(events.filter((e) => e.type === "saved")).toEqual([expect.objectContaining({ measurement_id: "petverse-01-1-1", weight_kg: 4.31 })]);
  });
  it("returns 409 when the visit belongs to another pet", async () => {
    const { visit_id } = await openVisitFor();
    const res = await measure(post("/api/measurements", m({ pet_id: bantay, visit_id })));
    expect(res.status).toBe(409);
    expect(await res.json()).toHaveProperty("error");
    expect((await db.select().from(schema.measurements))).toHaveLength(0);
  });
  it("returns 409 visit closed when the visit is closed", async () => {
    const { visit_id } = await openVisitFor();
    await db.update(schema.visits).set({ status: "closed", closed_at: new Date().toISOString() }).where(eq(schema.visits.id, visit_id));
    const res = await measure(post("/api/measurements", m({ pet_id: mingming, visit_id })));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "visit closed" });
  });
  it("returns 409 when the visit does not exist", async () => {
    const res = await measure(post("/api/measurements", m({ pet_id: mingming, visit_id: 999 })));
    expect(res.status).toBe(409);
  });
  it.each([0, -1.2, 61])("rejects weight_kg %s with 400", async (w) => {
    const { visit_id } = await openVisitFor();
    const res = await measure(post("/api/measurements", m({ pet_id: mingming, visit_id, weight_kg: w })));
    expect(res.status).toBe(400);
    expect((await db.select().from(schema.measurements))).toHaveLength(0);
  });
  it("rejects a key that does not match the body's device_id", async () => {
    const res = await measure(post("/api/measurements", m({ pet_id: mingming, visit_id: 1, device_id: "petverse-02" })));
    expect(res.status).toBe(401);
  });
});
