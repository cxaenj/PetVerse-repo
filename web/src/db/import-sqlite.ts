import Database from "better-sqlite3";
import { sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import type { DB } from "./client";
import * as schema from "./schema";

/** Parents before children, so foreign keys hold during the copy. */
const TABLES: [string, PgTable, { serial?: boolean; booleans?: string[] }][] = [
  ["users", schema.users, { serial: true, booleans: ["active"] }],
  ["pets", schema.pets, { serial: true }],
  ["tags", schema.tags, {}],
  ["care_items", schema.careItems, { serial: true, booleans: ["active"] }],
  ["visits", schema.visits, { serial: true }],
  ["measurements", schema.measurements, {}],
  ["devices", schema.devices, {}],
  ["scan_events", schema.scanEvents, { serial: true }],
  ["validation_tests", schema.validationTests, {}],
  ["validation_trials", schema.validationTrials, { serial: true }],
  ["flags", schema.flags, { serial: true }],
  ["care_records", schema.careRecords, { serial: true }],
  ["audit_log", schema.auditLog, { serial: true }],
];

/**
 * Copy every row of an old PetVerse SQLite file into an empty, migrated Postgres database, keeping ids,
 * then move each id counter past the highest copied id. Throws (and copies nothing) if any target table
 * already has rows. Returns rows copied per table (null = table missing from the SQLite file).
 */
export async function importSqlite(file: string, db: DB): Promise<Record<string, number | null>> {
  const lite = new Database(file, { readonly: true, fileMustExist: true });
  try {
    const liteTables = new Set((lite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((r) => r.name));

    for (const [name, table] of TABLES) {
      const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(table);
      if (row.n > 0) throw new Error(`Table "${name}" already has ${row.n} rows. Import only runs into an empty database.`);
    }

    const counts: Record<string, number | null> = {};
    await db.transaction(async (tx) => {
      for (const [name, table, opts] of TABLES) {
        if (!liteTables.has(name)) { counts[name] = null; continue; }
        const rows = lite.prepare(`SELECT * FROM "${name}"`).all() as Record<string, unknown>[];
        for (const r of rows) for (const b of opts.booleans ?? []) if (b in r) r[b] = Boolean(r[b]);
        for (let i = 0; i < rows.length; i += 500) {
          // Rows come straight from the matching SQLite table, so their keys are this table's columns.
          await tx.insert(table).values(rows.slice(i, i + 500) as never[]);
        }
        if (opts.serial) {
          await tx.execute(sql.raw(
            `SELECT setval(pg_get_serial_sequence('"${name}"', 'id'), COALESCE((SELECT MAX(id) FROM "${name}"), 0) + 1, false)`,
          ));
        }
        counts[name] = rows.length;
      }
    });
    return counts;
  } finally {
    lite.close();
  }
}
