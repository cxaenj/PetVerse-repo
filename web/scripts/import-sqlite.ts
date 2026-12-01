/**
 * One-time copy of the old local SQLite database into Supabase (DATABASE_URL).
 *
 *   npm run db:import-sqlite                    # reads ./data/petverse.db
 *   npm run db:import-sqlite -- path/to/file.db
 *
 * Run `npm run db:migrate` first. Refuses to run when any Supabase table already has rows, so it can
 * never overwrite or duplicate data. The SQLite file is opened read-only and left untouched.
 */
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "../src/db/schema";
import type { DB } from "../src/db/client";
import { importSqlite } from "../src/db/import-sqlite";

try { process.loadEnvFile(".env.local"); } catch { /* optional */ }

async function main() {
  const file = process.argv[2] ?? "./data/petverse.db";
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set in .env.local");
  const client = postgres(url, { prepare: false, max: 1 });
  try {
    const counts = await importSqlite(file, drizzle(client, { schema }) as unknown as DB);
    console.log(`Copied ${file} into Supabase:`);
    for (const [name, n] of Object.entries(counts)) console.log(`  ${name}: ${n ?? "(not in SQLite file)"}`);
  } finally {
    await client.end();
  }
}

main().then(() => process.exit(0), (e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
