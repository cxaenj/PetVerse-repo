/**
 * Demo data. `npm run db:seed` wipes every table and reinserts, so it is safe to rerun.
 * Pet ids start at 1 (Mingming = 1).
 */
import { pathToFileURL } from "node:url";
import { sql } from "drizzle-orm";
import { getDb, schema, type DB } from "./client";

type PetSeed = typeof schema.pets.$inferInsert & { tag: string; visits: { daysAgo: number; kg: number }[] };

const PETS: PetSeed[] = [
  { name: "Mingming", species: "cat", breed: "Puspin", sex: "female", owner_name: "Ana Reyes", tag: "04A1B2C3",
    visits: [{ daysAgo: 60, kg: 4.6 }, { daysAgo: 30, kg: 4.45 }, { daysAgo: 7, kg: 4.3 }] },
  { name: "Kuting", species: "cat", breed: "Siamese mix", sex: "male", owner_name: "Carlo Dizon", tag: "04B7C8D9",
    visits: [{ daysAgo: 14, kg: 5.2 }] },
  { name: "Mochi", species: "cat", breed: "Puspin", sex: "female", owner_name: "Bea Santos", tag: "04C1D2E3",
    visits: [{ daysAgo: 21, kg: 3.4 }] },
  { name: "Bantay", species: "dog", breed: "Aspin", sex: "male", owner_name: "Joel Cruz", tag: "04D4E5F6",
    visits: [{ daysAgo: 10, kg: 18.6 }] },
  { name: "Choco", species: "dog", breed: "Aspin", sex: "female", owner_name: "Lia Mendoza", tag: "04E7F8A9",
    visits: [{ daysAgo: 45, kg: 13.9 }] },
];

const UNASSIGNED_TAGS = ["04F1A2B3", "0499AA11"];

/** Titles from the validation table in the project PDF. */
const VALIDATION_TESTS: [string, string][] = [
  ["T01", "Display"], ["T02", "Known tag"], ["T03", "Unknown tag"], ["T04", "Weight accuracy"], ["T05", "Repeatability"],
  ["T06", "Unstable load"], ["T07", "Pet switching"], ["T08", "Failed save"], ["T09", "Retry"], ["T10", "Restart"],
];

/** Local 10:00 `daysAgo` days before now, as ISO. */
function daysAgoIso(daysAgo: number, hour = 10): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
}

export function seed(db: DB): void {
  db.transaction((tx) => {
    // Wipe children first (foreign keys are on).
    tx.delete(schema.measurements).run();
    tx.delete(schema.scanEvents).run();
    tx.delete(schema.visits).run();
    tx.delete(schema.tags).run();
    tx.delete(schema.pets).run();
    tx.delete(schema.validationTrials).run();
    tx.delete(schema.validationTests).run();
    tx.delete(schema.devices).run();
    tx.run(sql`DELETE FROM sqlite_sequence`);

    for (const { tag, visits, ...pet } of PETS) {
      const created = daysAgoIso(Math.max(...visits.map((v) => v.daysAgo)) + 1, 9);
      const p = tx.insert(schema.pets).values({ ...pet, owner_phone: null, created_at: created }).returning().get();
      tx.insert(schema.tags).values({ uid: tag, pet_id: p.id, first_seen_at: created, registered_at: created }).run();
      visits.forEach((v, i) => {
        const opened = daysAgoIso(v.daysAgo);
        const closed = daysAgoIso(v.daysAgo, 11);
        const visit = tx.insert(schema.visits).values({ pet_id: p.id, reason: "Checkup", status: "closed", opened_at: opened, closed_at: closed }).returning().get();
        tx.insert(schema.measurements).values({
          measurement_id: `seed-${p.id}-${i + 1}`, pet_id: p.id, visit_id: visit.id, device_id: "petverse-01",
          weight_kg: v.kg, tare_mode: pet.species === "dog" ? "empty" : "carrier", captured_at: daysAgoIso(v.daysAgo, 10),
        }).run();
      });
    }

    const now = new Date().toISOString();
    for (const uid of UNASSIGNED_TAGS) tx.insert(schema.tags).values({ uid, pet_id: null, first_seen_at: now }).run();
    tx.insert(schema.validationTests).values(VALIDATION_TESTS.map(([test_id, title]) => ({ test_id, title, status: "pending" as const }))).run();
  });
}

function main() {
  try { process.loadEnvFile(".env.local"); } catch { /* optional */ }
  seed(getDb());
  console.log(`Seeded ${PETS.length} pets, ${PETS.length + UNASSIGNED_TAGS.length} tags, ${VALIDATION_TESTS.length} validation tests.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
