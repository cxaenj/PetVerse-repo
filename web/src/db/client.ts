import path from "node:path";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

/** Any Drizzle Postgres database with our schema: Supabase (postgres-js) in the app, PGlite in tests. */
export type DB = PgDatabase<PgQueryResultHKT, typeof schema>;

export const MIGRATIONS_FOLDER = path.join(process.cwd(), "drizzle");

function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Add the Supabase connection string to .env.local (see .env.example).");
  return url;
}

/**
 * Open a connection pool. DATABASE_URL should be Supabase's session pooler (port 5432). Under the
 * transaction pooler (6543), postgres-js's Parse/Describe/Flush round trip for parameterised queries
 * can stall forever, which holds pool connections and freezes every page. `prepare: false` is kept so
 * either pooler works.
 */
function connect(url: string) {
  const client = postgres(url, { prepare: false, max: 5 });
  return { client, db: drizzle(client, { schema }) };
}

const g = globalThis as unknown as { __pvDb?: DB };

/** App-wide singleton on DATABASE_URL. Survives Next.js hot reloads. */
export function getDb(): DB {
  if (!g.__pvDb) g.__pvDb = connect(databaseUrl()).db as unknown as DB;
  return g.__pvDb;
}

/** Tests: swap the singleton for a PGlite database. */
export function setDbForTests(db: DB) {
  g.__pvDb = db;
}

/** Apply pending migrations in ./drizzle to DATABASE_URL (npm run db:migrate). */
export async function migrateDatabase(url = databaseUrl()): Promise<void> {
  const { client, db } = connect(url);
  try {
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  } finally {
    await client.end();
  }
}

export { schema };
