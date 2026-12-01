import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { schema } from "@/db/client";
import { importSqlite } from "@/db/import-sqlite";
import { createTestDb } from "../db";

/** A throwaway SQLite file built from the old SQLite migrations (never the real data/petverse.db). */
let dir: string;
let file: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "pv-import-"));
  file = path.join(dir, "old.db");
  const lite = new Database(file);
  const legacy = path.join(process.cwd(), "drizzle", "sqlite-legacy");
  for (const f of fs.readdirSync(legacy).filter((x) => x.endsWith(".sql")).sort()) {
    for (const stmt of fs.readFileSync(path.join(legacy, f), "utf8").split("--> statement-breakpoint")) if (stmt.trim()) lite.exec(stmt);
  }
  lite.exec(`
    INSERT INTO users (id, email, name, role, password_hash, active, created_at) VALUES (4, 'vet@x', 'Vet', 'vet', 'h', 0, '2026-11-01T00:00:00.000Z');
    INSERT INTO pets (id, name, species, sex, owner_name, created_at) VALUES (7, 'Testcat', 'cat', 'female', 'Owner', '2026-11-01T00:00:00.000Z');
    INSERT INTO tags (uid, pet_id, first_seen_at) VALUES ('04TEST01', 7, '2026-11-01T00:00:00.000Z');
    INSERT INTO visits (id, pet_id, status, stage, opened_at) VALUES (3, 7, 'closed', 'done', '2026-11-02T00:00:00.000Z');
    INSERT INTO measurements (measurement_id, pet_id, visit_id, device_id, weight_kg, captured_at) VALUES ('m-1', 7, 3, 'petverse-01', 3.456, '2026-11-02T00:00:00.000Z');
    INSERT INTO care_items (id, name, kind, species, interval_days, active) VALUES (2, 'Rabies', 'vaccine', 'both', 365, 1);
  `);
  lite.close();
});

afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("importSqlite", () => {
  it("copies rows with their ids, converts booleans, and continues ids after the highest one", async () => {
    const db = await createTestDb();
    const counts = await importSqlite(file, db);
    expect(counts).toMatchObject({ users: 1, pets: 1, tags: 1, visits: 1, measurements: 1, care_items: 1, flags: 0 });

    expect(await db.select().from(schema.users)).toMatchObject([{ id: 4, email: "vet@x", active: false }]);
    expect(await db.select().from(schema.careItems)).toMatchObject([{ id: 2, active: true }]);
    expect(await db.select().from(schema.measurements)).toMatchObject([{ measurement_id: "m-1", visit_id: 3, weight_kg: 3.456 }]);

    const [next] = await db.insert(schema.pets).values({ name: "New", species: "dog", owner_name: "O" }).returning();
    expect(next.id).toBe(8);
  });

  it("refuses to import into a database that already has rows", async () => {
    const db = await createTestDb();
    await db.insert(schema.pets).values({ name: "Existing", species: "cat", owner_name: "O" });
    await expect(importSqlite(file, db)).rejects.toThrow(/already has 1 rows/);
    expect(await db.select().from(schema.pets)).toHaveLength(1);
  });
});
