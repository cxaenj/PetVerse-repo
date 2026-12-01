/**
 * Demo data from the Interface Guide (Nov 30, 2026). `npm run db:seed` WIPES every table and reinserts,
 * so it is safe to rerun but never run it against a database with real pets.
 *
 * Three RFID tags:
 *   Tag 1  04A1B2C3  Lurie  cat, Persian, male, 3 kg   normal weigh-in, rabies overdue
 *   Tag 2  04B7C8D9  Lucky  cat, Persian, male, 4 kg   normal weigh-in, everything up to date
 *   Tag 3  0499AA11  (unlinked) Choco, dog, Shih Tzu, last visit 5.9 kg: scanning raises the
 *                    unknown-tag flag; link it to Choco in Admin, then today's ~6.5 kg shows weight watch.
 * Wrong-record test: Lucky (4 kg) on the scale with Lurie's tag = +33% vs 3 kg, so the reading is held.
 * Owner names and phone numbers are made up. Tag ids match scripts/fake-device.ts.
 */
import { pathToFileURL } from "node:url";
import { sql } from "drizzle-orm";
import { getDb, schema, type DB } from "./client";
import { ensureDefaultUsers } from "../server/users";

export const DEMO_TAGS = { lurie: "04A1B2C3", lucky: "04B7C8D9", choco: "0499AA11" } as const;

type CareSeed = { item: string; daysAgo: number };
type PetSeed = typeof schema.pets.$inferInsert & { tag: string | null; visits: { daysAgo: number; kg: number; reason: string }[]; care: CareSeed[] };

const PETS: PetSeed[] = [
  {
    name: "Lurie", species: "cat", breed: "Persian", sex: "male", birthdate: "2023-03-14",
    owner_name: "Marisol Tan", owner_phone: "0917 555 0142", tag: DEMO_TAGS.lurie,
    visits: [{ daysAgo: 95, kg: 3.05, reason: "Checkup" }, { daysAgo: 40, kg: 3.0, reason: "Grooming check" }],
    care: [{ item: "Rabies", daysAgo: 400 }, { item: "FVRCP", daysAgo: 200 }, { item: "Fecal exam", daysAgo: 95 }],
  },
  {
    name: "Lucky", species: "cat", breed: "Persian", sex: "male", birthdate: "2022-08-02",
    owner_name: "Paolo Villanueva", owner_phone: "0928 555 0187", tag: DEMO_TAGS.lucky,
    visits: [{ daysAgo: 60, kg: 3.95, reason: "Vaccination" }, { daysAgo: 20, kg: 4.0, reason: "Checkup" }],
    care: [{ item: "Rabies", daysAgo: 60 }, { item: "FVRCP", daysAgo: 60 }, { item: "FeLV/FIV test", daysAgo: 60 }, { item: "Fecal exam", daysAgo: 20 }],
  },
  {
    name: "Choco", species: "dog", breed: "Shih Tzu", sex: "female", birthdate: "2021-11-20",
    owner_name: "Rina Castillo", owner_phone: "0939 555 0110", tag: null,
    visits: [{ daysAgo: 50, kg: 5.9, reason: "Checkup" }],
    care: [{ item: "Rabies", daysAgo: 300 }, { item: "DHPP", daysAgo: 345 }],
  },
];

const CARE_ITEMS: (typeof schema.careItems.$inferInsert)[] = [
  { name: "Rabies", kind: "vaccine", species: "both", interval_days: 365 },
  { name: "FVRCP", kind: "vaccine", species: "cat", interval_days: 365 },
  { name: "DHPP", kind: "vaccine", species: "dog", interval_days: 365 },
  { name: "FeLV/FIV test", kind: "test", species: "cat", interval_days: 365 },
  { name: "Heartworm test", kind: "test", species: "dog", interval_days: 365 },
  { name: "Fecal exam", kind: "test", species: "both", interval_days: 180 },
];

/** Titles from the validation table in the project PDF. */
const VALIDATION_TESTS: [string, string][] = [
  ["T01", "Display"], ["T02", "Known tag"], ["T03", "Unknown tag"], ["T04", "Weight accuracy"], ["T05", "Repeatability"],
  ["T06", "Unstable load"], ["T07", "Pet switching"], ["T08", "Failed save"], ["T09", "Retry"], ["T10", "Restart"],
];

/** Local `hour`:00 `daysAgo` days before now, as ISO. */
function daysAgoIso(daysAgo: number, hour = 10): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
}

export async function seed(db: DB): Promise<void> {
  await db.transaction(async (tx) => {
    // Wipe every table and restart the id counters.
    await tx.execute(sql`TRUNCATE TABLE flags, care_records, care_items, audit_log, measurements, scan_events, visits, tags, pets,
      users, validation_trials, validation_tests, devices RESTART IDENTITY CASCADE`);

    const items = new Map<string, typeof schema.careItems.$inferSelect>();
    for (const c of CARE_ITEMS) {
      const [row] = await tx.insert(schema.careItems).values(c).returning();
      items.set(row.name, row);
    }

    for (const { tag, visits, care, ...pet } of PETS) {
      const oldest = Math.max(...visits.map((v) => v.daysAgo), ...care.map((c) => c.daysAgo));
      const created = daysAgoIso(oldest + 1, 9);
      const [p] = await tx.insert(schema.pets).values({ ...pet, created_at: created }).returning();
      if (tag) await tx.insert(schema.tags).values({ uid: tag, pet_id: p.id, first_seen_at: created, registered_at: created });
      const visitIds = new Map<number, number>();
      for (const [i, v] of visits.entries()) {
        const [visit] = await tx.insert(schema.visits).values({
          pet_id: p.id, reason: v.reason, status: "closed", stage: "done", queue_no: 1,
          opened_at: daysAgoIso(v.daysAgo), closed_at: daysAgoIso(v.daysAgo, 11),
        }).returning();
        visitIds.set(v.daysAgo, visit.id);
        await tx.insert(schema.measurements).values({
          measurement_id: `seed-${p.id}-${i + 1}`, pet_id: p.id, visit_id: visit.id, device_id: "petverse-01",
          weight_kg: v.kg, tare_mode: pet.species === "dog" ? "empty" : "carrier", captured_at: daysAgoIso(v.daysAgo, 10),
        });
      }
      for (const c of care) {
        const item = items.get(c.item)!;
        const given = daysAgoIso(c.daysAgo, 10);
        await tx.insert(schema.careRecords).values({
          pet_id: p.id, item_id: item.id, visit_id: visitIds.get(c.daysAgo) ?? null, given_at: given,
          next_due_at: new Date(Date.parse(given) + item.interval_days * 86_400_000).toISOString(),
        });
      }
    }

    await tx.insert(schema.validationTests).values(VALIDATION_TESTS.map(([test_id, title]) => ({ test_id, title, status: "pending" as const })));
  });
  await ensureDefaultUsers(db);
}

async function main() {
  try { process.loadEnvFile(".env.local"); } catch { /* optional */ }
  if (!process.argv.includes("--yes")) {
    console.error("db:seed WIPES every table in DATABASE_URL (your Supabase database) and loads demo pets.\nRerun with: npm run db:seed -- --yes");
    process.exit(1);
  }
  await seed(getDb());
  console.log(`Seeded ${PETS.length} pets (Lurie, Lucky, Choco), ${CARE_ITEMS.length} care items, ${VALIDATION_TESTS.length} validation tests.`);
  console.log("Staff accounts: admin@ / vet@ / assistant@petverse.local, password = DEFAULT_STAFF_PASSWORD or STAFF_PASSCODE.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
