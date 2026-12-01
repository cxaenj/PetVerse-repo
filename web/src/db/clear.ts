/**
 * Script to delete all placeholder / demo data from the database.
 * Run with: npm run db:clear
 */
import { pathToFileURL } from "node:url";
import { sql } from "drizzle-orm";
import { getDb, schema, type DB } from "./client";

const VALIDATION_TESTS: [string, string][] = [
  ["T01", "Display"],
  ["T02", "Known tag"],
  ["T03", "Unknown tag"],
  ["T04", "Weight accuracy"],
  ["T05", "Repeatability"],
  ["T06", "Unstable load"],
  ["T07", "Pet switching"],
  ["T08", "Failed save"],
  ["T09", "Retry"],
  ["T10", "Restart"],
];

export async function clearPlaceholderData(db: DB): Promise<void> {
  await db.transaction(async (tx) => {
    // Wipe all transactional, patient, visit, and measurement data (plus rows that point at them).
    await tx.execute(sql`TRUNCATE TABLE flags, care_records, measurements, scan_events, visits, tags, pets,
      validation_trials, devices, validation_tests RESTART IDENTITY CASCADE`);

    // Reset standard validation test suite protocol items to clean 'pending' state
    await tx.insert(schema.validationTests)
      .values(
        VALIDATION_TESTS.map(([test_id, title]) => ({
          test_id,
          title,
          status: "pending" as const,
          notes: null,
          evidence_url: null,
          updated_at: null,
        }))
      );
  });
}

async function main() {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    /* optional */
  }
  if (!process.argv.includes("--yes")) {
    console.error("db:clear DELETES all pets, visits and readings in DATABASE_URL (your Supabase database).\nRerun with: npm run db:clear -- --yes");
    process.exit(1);
  }
  await clearPlaceholderData(getDb());
  console.log("Deleted all placeholder data. Database tables are now clean.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
}
