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

export function clearPlaceholderData(db: DB): void {
  db.transaction((tx) => {
    // Wipe all transactional, patient, visit, and measurement data
    tx.delete(schema.measurements).run();
    tx.delete(schema.scanEvents).run();
    tx.delete(schema.visits).run();
    tx.delete(schema.tags).run();
    tx.delete(schema.pets).run();
    tx.delete(schema.validationTrials).run();
    tx.delete(schema.devices).run();
    tx.delete(schema.validationTests).run();
    tx.run(sql`DELETE FROM sqlite_sequence`);

    // Reset standard validation test suite protocol items to clean 'pending' state
    tx.insert(schema.validationTests)
      .values(
        VALIDATION_TESTS.map(([test_id, title]) => ({
          test_id,
          title,
          status: "pending" as const,
          notes: null,
          evidence_url: null,
          updated_at: null,
        }))
      )
      .run();
  });
}

function main() {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    /* optional */
  }
  clearPlaceholderData(getDb());
  console.log("Deleted all placeholder data. Database tables are now clean.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
