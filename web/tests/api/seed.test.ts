import { describe, it, expect } from "vitest";
import { createDb, schema } from "@/db/client";
import { seed } from "@/db/seed";

describe("seed", () => {
  it("is idempotent and matches the demo data", () => {
    const db = createDb(":memory:");
    seed(db);
    seed(db);
    const pets = db.select().from(schema.pets).all();
    expect(pets.map((p) => p.name)).toEqual(["Mingming", "Kuting", "Mochi", "Bantay", "Choco"]);
    expect(pets[0]).toMatchObject({ id: 1, species: "cat", breed: "Puspin", sex: "female", owner_name: "Ana Reyes", owner_phone: null });
    const tags = db.select().from(schema.tags).all();
    expect(tags).toHaveLength(7);
    expect(tags.filter((t) => t.pet_id === null).map((t) => t.uid).sort()).toEqual(["0499AA11", "04F1A2B3"]);
    const ming = db.select().from(schema.measurements).all().filter((m) => m.pet_id === 1)
      .sort((a, b) => a.captured_at.localeCompare(b.captured_at)).map((m) => m.weight_kg);
    expect(ming).toEqual([4.6, 4.45, 4.3]);
    const visits = db.select().from(schema.visits).all();
    expect(visits).toHaveLength(7);
    expect(visits.every((v) => v.status === "closed")).toBe(true);
    const tests = db.select().from(schema.validationTests).all();
    expect(tests.map((t) => t.test_id)).toEqual(["T01", "T02", "T03", "T04", "T05", "T06", "T07", "T08", "T09", "T10"]);
    expect(tests.every((t) => t.status === "pending")).toBe(true);
    expect(tests[3].title).toBe("Weight accuracy");
    expect(db.select().from(schema.validationTrials).all()).toHaveLength(0);
  });
});
