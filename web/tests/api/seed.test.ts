import { describe, it, expect, beforeEach } from "vitest";
import { schema } from "@/db/client";
import { createTestDb } from "../db";
import { DEMO_TAGS, seed } from "@/db/seed";
import { dueSummary, petDue } from "@/server/clinic";

beforeEach(async () => {
  process.env.STAFF_PASSCODE = "letmein";
});

describe("seed (Interface Guide sample pets)", () => {
  it("is idempotent and matches the guide", async () => {
    const db = await createTestDb();
    await seed(db);
    await seed(db);
    const pets = (await db.select().from(schema.pets));
    expect(pets.map((p) => p.name)).toEqual(["Lurie", "Lucky", "Choco"]);
    expect(pets[0]).toMatchObject({ species: "cat", breed: "Persian", sex: "male" });
    expect(pets[2]).toMatchObject({ species: "dog", breed: "Shih Tzu" });
    const tags = (await db.select().from(schema.tags));
    expect(tags.map((t) => t.uid).sort()).toEqual([DEMO_TAGS.lurie, DEMO_TAGS.lucky].sort());
    const last = async (id: number) => (await db.select().from(schema.measurements)).filter((m) => m.pet_id === id)
      .sort((a, b) => b.captured_at.localeCompare(a.captured_at))[0].weight_kg;
    expect([await last(pets[0].id), await last(pets[1].id), await last(pets[2].id)]).toEqual([3.0, 4.0, 5.9]);
    expect((await db.select().from(schema.visits)).every((v) => v.status === "closed" && v.stage === "done")).toBe(true);
    expect((await db.select().from(schema.users)).map((u) => u.role).sort()).toEqual(["admin", "assistant", "vet"]);
    expect((await db.select().from(schema.validationTests))).toHaveLength(10);
    expect((await db.select().from(schema.flags))).toHaveLength(0);
  });
  it("gives Lurie an overdue rabies vaccine and keeps Lucky up to date", async () => {
    const db = await createTestDb();
    await seed(db);
    const [lurie, lucky] = (await db.select().from(schema.pets));
    expect(await dueSummary(lurie.id)).toMatchObject({ overdue: 1, label: "Rabies overdue" });
    expect((await petDue(lucky.id)).every((d) => d.status === "up_to_date")).toBe(true);
  });
});
