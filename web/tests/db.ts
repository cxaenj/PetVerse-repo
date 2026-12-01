import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { MIGRATIONS_FOLDER, schema, setDbForTests, type DB } from "@/db/client";

/**
 * In-memory Postgres (PGlite) with the real migrations applied. Migrating once and cloning keeps each
 * fresh database fast; tests never touch DATABASE_URL (Supabase).
 */
let template: Promise<PGlite> | null = null;

async function migratedTemplate(): Promise<PGlite> {
  const pg = new PGlite();
  await migrate(drizzle(pg, { schema }), { migrationsFolder: MIGRATIONS_FOLDER });
  return pg;
}

/** A fresh empty database, installed as the app's getDb() singleton. */
export async function createTestDb(): Promise<DB> {
  template ??= migratedTemplate();
  const pg = await (await template).clone();
  const db = drizzle({ client: pg as PGlite, schema }) as unknown as DB;
  setDbForTests(db);
  return db;
}
