import { describe, it, expect, beforeEach } from "vitest";
import { schema, type DB } from "@/db/client";
import { getPublicMetrics, listDevices, listVisits, listPets, getPet, listTags, getValidation } from "@/server/queries";
import { freshDb } from "./helpers";

let db: DB;
let mingming: number;
let bantay: number;

beforeEach(async () => {
  ({ db, mingming, bantay } = await freshDb());
});

describe("getPublicMetrics", () => {
  it("is empty on a fresh DB", async () => {
    expect(await getPublicMetrics()).toEqual({ mae_kg: null, trials: 0, tag_read_pct: null, scans: 0, saved: 0 });
  });

  it("computes MAE over T04 trials only, tag-read % over assigned tags, and saved count", async () => {
    await db.insert(schema.validationTrials).values([
      { test_id: "T04", reference_kg: 1, measured_kg: 1.02 },
      { test_id: "T04", reference_kg: 2, measured_kg: 1.97 },
      { test_id: "T05", reference_kg: 2, measured_kg: 3 },
    ]);
    await db.insert(schema.scanEvents).values([
      { device_id: "d", uid: "04A1B2C3", matched_pet_id: mingming },
      { device_id: "d", uid: "04A1B2C3", matched_pet_id: mingming },
      { device_id: "d", uid: "04D4E5F6", matched_pet_id: null },
      { device_id: "d", uid: "0499AA11", matched_pet_id: null },
    ]);
    const [v] = (await db.insert(schema.visits).values({ pet_id: mingming }).returning());
    await db.insert(schema.measurements).values({ measurement_id: "a-1-1", pet_id: mingming, visit_id: v.id, device_id: "d", weight_kg: 4.3 });

    const m = await getPublicMetrics();
    expect(m.mae_kg).toBeCloseTo(0.025, 6);
    expect(m.trials).toBe(2);
    expect(m.scans).toBe(3);
    expect(m.tag_read_pct).toBeCloseTo((2 / 3) * 100, 6);
    expect(m.saved).toBe(1);
  });
});

describe("other queries", () => {
  it("listDevices marks a device online only when seen in the last 30 s", async () => {
    await db.insert(schema.devices).values([
      { id: "a", last_seen: new Date().toISOString(), parts_json: '{"rfid":true,"hx711":true,"tft":false}' },
      { id: "b", last_seen: new Date(Date.now() - 60_000).toISOString() },
      { id: "c", last_seen: null },
    ]);
    const d = Object.fromEntries((await listDevices()).map((x) => [x.id, x]));
    expect(d.a.online).toBe(true);
    expect(d.a.parts).toEqual({ rfid: true, hx711: true, tft: false });
    expect(d.b.online).toBe(false);
    expect(d.c.online).toBe(false);
  });

  it("listVisits filters by local date and includes pet name and measurement count", async () => {
    const [today] = (await db.insert(schema.visits).values({ pet_id: mingming }).returning());
    await db.insert(schema.visits).values({ pet_id: bantay, opened_at: "2020-01-01T12:00:00.000Z" });
    await db.insert(schema.measurements).values({ measurement_id: "a-1-1", pet_id: mingming, visit_id: today.id, device_id: "d", weight_kg: 4.3 });
    const d = new Date();
    const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const rows = await listVisits({ date: local });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: today.id, pet_name: "Mingming", species: "cat", measurement_count: 1 });
    expect(await listVisits()).toHaveLength(2);
  });

  it("listPets searches by name or owner", async () => {
    expect((await listPets("ming")).map((p) => p.name)).toEqual(["Mingming"]);
    expect((await listPets("joel")).map((p) => p.name)).toEqual(["Bantay"]);
    expect(await listPets()).toHaveLength(2);
  });

  it("getPet returns visits, measurements and tags, or null", async () => {
    const p = (await getPet(mingming))!;
    expect(p.name).toBe("Mingming");
    expect(p.tags.map((t) => t.uid)).toEqual(["04A1B2C3"]);
    expect(p.visits).toEqual([]);
    expect(p.measurements).toEqual([]);
    expect(await getPet(999)).toBeNull();
  });

  it("listTags includes the pet name", async () => {
    await db.insert(schema.tags).values({ uid: "04F1A2B3" });
    const t = Object.fromEntries((await listTags()).map((x) => [x.uid, x]));
    expect(t["04A1B2C3"].pet_name).toBe("Mingming");
    expect(t["04F1A2B3"].pet_name).toBeNull();
  });

  it("getValidation returns tests and trials", async () => {
    await db.insert(schema.validationTests).values({ test_id: "T01", title: "Display" });
    await db.insert(schema.validationTrials).values({ test_id: "T04", reference_kg: 1, measured_kg: 1 });
    const v = await getValidation();
    expect(v.tests).toHaveLength(1);
    expect(v.trials).toHaveLength(1);
  });
});
