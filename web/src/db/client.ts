import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import fs from "node:fs";
import path from "node:path";
import * as schema from "./schema";

export type DB = BetterSQLite3Database<typeof schema>;

/** Open (and migrate) a database file. Use ":memory:" in tests. */
export function createDb(file: string): DB {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  return db;
}

const g = globalThis as unknown as { __pvDb?: DB };

/** App-wide singleton, path from DATABASE_PATH (default ./data/petverse.db). */
export function getDb(): DB {
  if (!g.__pvDb) g.__pvDb = createDb(process.env.DATABASE_PATH ?? "./data/petverse.db");
  return g.__pvDb;
}

/** Tests: swap the singleton for a fresh in-memory DB. */
export function setDbForTests(db: DB) {
  g.__pvDb = db;
}

export { schema };
