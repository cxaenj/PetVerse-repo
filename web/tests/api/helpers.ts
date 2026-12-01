import { eq } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db/client";
import { createTestDb } from "../db";
import { createSessionToken, STAFF_COOKIE, type Role } from "@/server/auth";
import { ensureDefaultUsers } from "@/server/users";

export const KEY = "test-key-01";
export const DEVICE = "petverse-01";

/** Fresh in-memory DB with Mingming (cat, 04A1B2C3) and Bantay (dog, 04D4E5F6). */
export async function freshDb(): Promise<{ db: DB; mingming: number; bantay: number }> {
  process.env.DEVICE_KEYS = `${DEVICE}:${KEY},petverse-02:other-key`;
  process.env.STAFF_PASSCODE = "letmein";
  const db = await createTestDb();
  await ensureDefaultUsers(db); // admin@, vet@, assistant@petverse.local, password "letmein"
  const [m] = (await db.insert(schema.pets).values({ name: "Mingming", species: "cat", breed: "Puspin", sex: "female", owner_name: "Ana Reyes" }).returning());
  const [b] = (await db.insert(schema.pets).values({ name: "Bantay", species: "dog", breed: "Aspin", sex: "male", owner_name: "Joel Cruz" }).returning());
  await db.insert(schema.tags).values([
    { uid: "04A1B2C3", pet_id: m.id, registered_at: new Date().toISOString() },
    { uid: "04D4E5F6", pet_id: b.id, registered_at: new Date().toISOString() },
  ]);
  return { db, mingming: m.id, bantay: b.id };
}

export function post(path: string, body: unknown, key: string | null = KEY): Request {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (key !== null) headers["x-device-key"] = key;
  return new Request(`http://localhost${path}`, { method: "POST", headers, body: JSON.stringify(body) });
}

/** Session token for the default account with this role (needs freshDb() first). */
export async function staffToken(role: Role = "admin"): Promise<string> {
  const u = (await getDb().select().from(schema.users).where(eq(schema.users.role, role)))[0];
  if (!u) throw new Error(`no ${role} user; call freshDb() first`);
  return createSessionToken(u.id, u.role);
}

export const staffCookieHeader = async (role: Role = "admin") => `${STAFF_COOKIE}=${encodeURIComponent(await staffToken(role))}`;
