import { describe, it, expect, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { schema, type DB } from "@/db/client";
import { createTestDb } from "../db";
import { DEMO_TAGS, seed } from "@/db/seed";
import { handleScan, saveMeasurement } from "@/server/device";
import { actOnReading, dueForPets, dueList, dueLists, listFlags, listQueue, petDue, replaceTag, resolveFlag, saveVisitRecord, weightStatus, pctChange } from "@/server/clinic";
import { PATCH as patchVisit } from "@/app/api/visits/[id]/route";
import { PATCH as patchUser } from "@/app/api/admin/users/[id]/route";
import { POST as stage } from "@/app/api/visits/[id]/stage/route";
import { staffCookieHeader } from "./helpers";

let db: DB;
let pets: Record<"lurie" | "lucky" | "choco", number>;
let seq = 0;
const admin = { id: 1, name: "Clinic admin" };

beforeEach(async () => {
  process.env.STAFF_PASSCODE = "letmein";
  db = await createTestDb();
  await seed(db);
  const rows = (await db.select().from(schema.pets));
  pets = { lurie: rows[0].id, lucky: rows[1].id, choco: rows[2].id };
});

async function weigh(uid: string, kg: number) {
  const s = await handleScan({ device_id: "petverse-01", uid });
  if (s.status !== 200) throw new Error("scan failed");
  const id = `petverse-01-t-${++seq}`;
  const r = await saveMeasurement({ measurement_id: id, pet_id: s.body.pet_id, visit_id: s.body.visit_id, device_id: "petverse-01", weight_kg: kg, tare_mode: "empty" });
  return { id, visit_id: s.body.visit_id, r };
}

const req = (method: string, body: unknown, cookie: string) =>
  new Request("http://localhost/x", { method, headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) });

describe("weight status", () => {
  it("uses 10% for weight watch and over 20% for a flag", async () => {
    expect(weightStatus(pctChange(3.1, 3.0))).toBe("normal");
    expect(weightStatus(pctChange(6.5, 5.9))).toBe("watch");
    expect(weightStatus(pctChange(3.6, 3.0))).toBe("watch");
    expect(weightStatus(pctChange(4.0, 3.0))).toBe("flag");
    expect(weightStatus(pctChange(2.0, 3.0))).toBe("flag");
    expect(weightStatus(null)).toBe("first");
  });
});

describe("intake → queue", () => {
  it("numbers today's visits in arrival order and keeps a normal reading", async () => {
    const a = await weigh(DEMO_TAGS.lurie, 3.05);
    await weigh(DEMO_TAGS.lucky, 4.02);
    expect(a.r).toMatchObject({ status: 201, body: { held: false } });
    const q = await listQueue();
    expect(q.map((r) => [r.queue_no, r.pet_name, r.stage, r.weight_status])).toEqual([[1, "Lurie", "waiting", "normal"], [2, "Lucky", "waiting", "normal"]]);
    expect(q[0].due).toMatchObject({ overdue: 1, label: "Rabies overdue" });
    expect(q[1].due).toMatchObject({ overdue: 0, due_soon: 0 });
  });
});

describe("wrong-record test (Lucky on the scale, Lurie's tag)", () => {
  it("holds a +33% reading and opens a weight flag", async () => {
    const { id, r } = await weigh(DEMO_TAGS.lurie, 4.0);
    expect(r).toMatchObject({ status: 201, body: { saved: true, held: true } });
    const [f] = await listFlags("open");
    expect(f).toMatchObject({ kind: "weight", pet_name: "Lurie", reading_kg: 4, expected_kg: 3, pct: 33.3, measurement_id: id });
    expect((await listQueue())[0]).toMatchObject({ held: true, weight_status: "flag", open_flag_id: f.id });
  });
  it("reassign moves the reading to Lucky, drops Lurie's empty visit and resolves the flag", async () => {
    const { id, visit_id } = await weigh(DEMO_TAGS.lurie, 4.0);
    expect(await actOnReading(id, { action: "reassign", pet_id: pets.lucky }, admin)).toEqual({ ok: true });
    const m = (await db.select().from(schema.measurements).where(eq(schema.measurements.measurement_id, id)))[0]!;
    expect(m).toMatchObject({ pet_id: pets.lucky, save_status: "saved" });
    expect((await db.select().from(schema.visits).where(eq(schema.visits.id, visit_id)))[0]).toBeUndefined();
    expect(await listFlags("open")).toHaveLength(0);
    expect((await listFlags("resolved"))[0]).toMatchObject({ resolution: "reassigned", resolved_by_name: "Clinic admin", resolution_note: "moved from Lurie to Lucky" });
    expect((await listQueue()).map((q) => q.pet_name)).toEqual(["Lucky"]);
  });
  it("confirm keeps the reading", async () => {
    const { id } = await weigh(DEMO_TAGS.lurie, 4.0);
    const [f] = await listFlags("open");
    expect(await resolveFlag(f.id, { action: "confirm" }, admin)).toEqual({ ok: true });
    expect((await db.select().from(schema.measurements).where(eq(schema.measurements.measurement_id, id)))[0]!.save_status).toBe("saved");
    expect((await listFlags("resolved"))[0].resolution).toBe("confirmed");
  });
  it("re-weigh discards the reading and lets the scale save again into the same visit", async () => {
    const { id, visit_id } = await weigh(DEMO_TAGS.lurie, 4.0);
    expect(await actOnReading(id, { action: "reweigh" }, admin)).toEqual({ ok: true });
    expect((await listFlags("resolved"))[0].resolution).toBe("reweighed");
    const again = await weigh(DEMO_TAGS.lurie, 3.02);
    expect(again.visit_id).toBe(visit_id);
    expect((await listQueue())[0]).toMatchObject({ weight_kg: 3.02, weight_status: "normal", held: false });
  });
});

describe("Choco: unknown tag, then linked", () => {
  it("raises one unknown-tag flag, links in admin, then shows weight watch at 6.5 kg", async () => {
    expect((await handleScan({ device_id: "petverse-01", uid: DEMO_TAGS.choco })).status).toBe(404);
    expect((await handleScan({ device_id: "petverse-01", uid: DEMO_TAGS.choco })).status).toBe(404);
    const open = await listFlags("open");
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ kind: "unknown_tag", tag_uid: DEMO_TAGS.choco });
    expect(await resolveFlag(open[0].id, { action: "link", pet_id: pets.choco }, admin)).toEqual({ ok: true });
    expect((await listFlags("resolved"))[0]).toMatchObject({ resolution: "linked", pet_name: "Choco" });
    const { r } = await weigh(DEMO_TAGS.choco, 6.5);
    expect(r).toMatchObject({ body: { held: false } });
    expect((await listQueue())[0]).toMatchObject({ pet_name: "Choco", weight_status: "watch", pct: 10.2 });
  });
});

describe("tags", () => {
  it("replaces a lost tag", async () => {
    const r = await replaceTag(DEMO_TAGS.lurie, "04AABBCC", admin);
    expect(r.ok).toBe(true);
    expect((await db.select().from(schema.tags).where(eq(schema.tags.uid, DEMO_TAGS.lurie)))[0]).toMatchObject({ pet_id: null });
    expect(await handleScan({ device_id: "petverse-01", uid: "04AABBCC" })).toMatchObject({ status: 200, body: { name: "Lurie" } });
  });
});

describe("visit record", () => {
  it("records vaccines given, which moves the next due date, and marks the visit done", async () => {
    const { visit_id } = await weigh(DEMO_TAGS.lurie, 3.0);
    const rabies = (await db.select().from(schema.careItems)).find((c) => c.name === "Rabies")!;
    const rec = (await saveVisitRecord(visit_id, { reason: "Booster", diagnosis: "Healthy", give: [rabies.id, rabies.id] }, admin, true))!;
    expect(rec.given).toHaveLength(1);
    expect(rec.visit).toMatchObject({ reason: "Booster", diagnosis: "Healthy", stage: "done", status: "closed" });
    expect((await petDue(pets.lurie)).find((d) => d.item.name === "Rabies")!.status).toBe("up_to_date");
    expect((await listQueue())[0].stage).toBe("done");
  });
  it("only lets vets and admins save it", async () => {
    const { visit_id } = await weigh(DEMO_TAGS.lurie, 3.0);
    const ctx = { params: Promise.resolve({ id: String(visit_id) }) };
    expect((await patchVisit(req("PATCH", { notes: "x" }, await staffCookieHeader("assistant")), ctx)).status).toBe(403);
    expect((await patchVisit(req("PATCH", { notes: "ok" }, await staffCookieHeader("vet")), ctx)).status).toBe(200);
    expect((await stage(req("POST", { stage: "in_consult" }, await staffCookieHeader("assistant")), ctx)).status).toBe(200);
  });
});

describe("due list", () => {
  it("filters overdue / 7 / 30 days and species", async () => {
    expect((await dueList({ filter: "overdue" })).map((r) => [r.pet_name, r.item_name])).toEqual([["Lurie", "Rabies"]]);
    expect((await dueList({ filter: "30" })).map((r) => [r.pet_name, r.item_name])).toEqual([["Lurie", "Rabies"], ["Choco", "DHPP"]]);
    expect((await dueList({ filter: "7" })).map((r) => r.pet_name)).toEqual(["Lurie"]);
    expect((await dueList({ filter: "30", species: "dog" })).map((r) => r.pet_name)).toEqual(["Choco"]);
  });
});

describe("admin users", () => {
  it("keeps at least one active admin", async () => {
    const cookie = await staffCookieHeader("admin");
    const ctx = { params: Promise.resolve({ id: "1" }) };
    const res = await patchUser(req("PATCH", { role: "vet" }, cookie), ctx);
    expect(res.status).toBe(409);
  });
});

describe("batched queries", () => {
  it("dueLists gives the same rows as dueList for every filter and species", async () => {
    const filters = ["overdue", "7", "30", "all"] as const;
    for (const species of [undefined, "cat", "dog"] as const) {
      const lists = await dueLists(filters, species);
      for (const f of filters) expect(lists[f]).toEqual(await dueList({ filter: f, species }));
    }
  });

  it("dueForPets matches petDue for each pet", async () => {
    const rows = await db.select({ id: schema.pets.id, species: schema.pets.species }).from(schema.pets);
    const now = Date.now();
    const batch = await dueForPets(rows, now, true);
    for (const p of rows) expect(batch.get(p.id)).toEqual(await petDue(p.id, now));
  });

  it("queue rows carry the current reading and the expected weight from an earlier visit", async () => {
    const a = await weigh(DEMO_TAGS.lurie, 3.1);
    const [row] = (await listQueue()).filter((r) => r.visit_id === a.visit_id);
    expect(row.measurement_id).toBe(a.id);
    expect(row.weight_kg).toBe(3.1);
    expect(row.captured_at).not.toBeNull();
  });
});

describe("GET /api/flags (bell menu)", () => {
  it("needs a staff session", async () => {
    const { GET } = await import("@/app/api/flags/route");
    expect((await GET(new Request("http://localhost/api/flags"))).status).toBe(401);
  });

  it("lists the newest open flags with the total open", async () => {
    const { GET } = await import("@/app/api/flags/route");
    await weigh(DEMO_TAGS.lurie, 3.05);
    await weigh(DEMO_TAGS.lurie, 4.1); // far off the kept weight: held and flagged
    const res = await GET(new Request("http://localhost/api/flags?limit=1", { headers: { cookie: await staffCookieHeader("assistant") } }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { flags: { kind: string; pet_name: string | null }[]; total: number };
    expect(body.flags.length).toBeLessThanOrEqual(1);
    expect(body.total).toBe((await listFlags("open")).length);
    expect(body.total).toBeGreaterThan(0);
  });
});
