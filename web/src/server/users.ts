import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { asc, count, desc, eq } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db/client";
import type { Role, Session } from "./auth";

export type UserRow = typeof schema.users.$inferSelect;
export type PublicUser = Omit<UserRow, "password_hash">;

const KEYLEN = 32;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, KEYLEN);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, saltHex, hashHex] = stored.split("$");
  if (scheme !== "scrypt" || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const got = scryptSync(password, Buffer.from(saltHex, "hex"), expected.length);
  return got.length === expected.length && timingSafeEqual(got, expected);
}

/** A fixed hash so unknown emails cost the same as wrong passwords. */
let dummyHash: string | null = null;

export const DEFAULT_USERS: { email: string; name: string; role: Role }[] = [
  { email: "admin@petverse.local", name: "Clinic admin", role: "admin" },
  { email: "vet@petverse.local", name: "Dr. Reyes", role: "vet" },
  { email: "assistant@petverse.local", name: "Front desk", role: "assistant" },
];

/**
 * First run: when there are no accounts, create one per role. Their password is DEFAULT_STAFF_PASSWORD,
 * else STAFF_PASSCODE (the old shared passcode), so existing staff can still sign in.
 */
export async function ensureDefaultUsers(db: DB = getDb()): Promise<void> {
  const n = (await db.select({ n: count() }).from(schema.users))[0]?.n ?? 0;
  if (n > 0) return;
  const password = process.env.DEFAULT_STAFF_PASSWORD || process.env.STAFF_PASSCODE;
  if (!password) return;
  await db.insert(schema.users).values(DEFAULT_USERS.map((u) => ({ ...u, password_hash: hashPassword(password) })))
    .onConflictDoNothing({ target: schema.users.email });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const strip = ({ password_hash: _h, ...u }: UserRow): PublicUser => u;

/** The user for these credentials, or null. Email match is case-insensitive. */
export async function authenticate(email: string, password: string): Promise<PublicUser | null> {
  await ensureDefaultUsers();
  const [row] = await getDb().select().from(schema.users).where(eq(schema.users.email, email.trim().toLowerCase()));
  if (!row || !row.active) {
    verifyPassword(password, (dummyHash ??= hashPassword("not-a-real-password")));
    return null;
  }
  return verifyPassword(password, row.password_hash) ? strip(row) : null;
}

/**
 * One-tap sign-in for the sample accounts on the login page. Dev only: it is off whenever the app runs
 * as a production build (`next start`), and QUICK_LOGIN=0 turns it off in dev too.
 */
export function quickLoginEnabled(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.QUICK_LOGIN !== "0";
}

/** The sample account for this email, only if it is one of DEFAULT_USERS and still active. No password. */
export async function quickLoginUser(email: string): Promise<PublicUser | null> {
  const e = email.trim().toLowerCase();
  if (!DEFAULT_USERS.some((u) => u.email === e)) return null;
  await ensureDefaultUsers();
  const [row] = await getDb().select().from(schema.users).where(eq(schema.users.email, e));
  return row && row.active ? strip(row) : null;
}

export async function getUser(id: number): Promise<PublicUser | null> {
  const [row] = await getDb().select().from(schema.users).where(eq(schema.users.id, id));
  return row ? strip(row) : null;
}

/** The signed-in user, only if the account still exists and is active. */
export async function userForSession(s: Session | null): Promise<PublicUser | null> {
  if (!s) return null;
  const u = await getUser(s.userId);
  return u && u.active ? u : null;
}

export async function listUsers(): Promise<PublicUser[]> {
  return (await getDb().select().from(schema.users).orderBy(asc(schema.users.name))).map(strip);
}

export async function createUser(d: { email: string; name: string; role: Role; password: string }): Promise<PublicUser> {
  const [row] = await getDb().insert(schema.users)
    .values({ email: d.email.trim().toLowerCase(), name: d.name.trim(), role: d.role, password_hash: hashPassword(d.password) })
    .returning();
  return strip(row);
}

export async function updateUser(id: number, d: { name?: string; role?: Role; active?: boolean; password?: string }): Promise<PublicUser | null> {
  const set: Partial<UserRow> = {};
  if (d.name !== undefined) set.name = d.name.trim();
  if (d.role !== undefined) set.role = d.role;
  if (d.active !== undefined) set.active = d.active;
  if (d.password) set.password_hash = hashPassword(d.password);
  if (Object.keys(set).length === 0) return await getUser(id);
  const [row] = await getDb().update(schema.users).set(set).where(eq(schema.users.id, id)).returning();
  return row ? strip(row) : null;
}

/* ---------- audit log ---------- */

export type Actor = { id: number; name: string } | null;

export async function actorFor(s: Session | null): Promise<Actor> {
  const u = s ? await getUser(s.userId) : null;
  return u ? { id: u.id, name: u.name } : null;
}

export async function audit(actor: Actor, action: string, entity: string, entityId: string | number | null, detail?: string): Promise<void> {
  await getDb().insert(schema.auditLog).values({
    user_id: actor?.id ?? null,
    user_name: actor?.name ?? "Scale",
    action,
    entity,
    entity_id: entityId === null ? null : String(entityId),
    detail: detail ?? null,
    at: new Date().toISOString(),
  });
}

export async function listAudit(limit = 200): Promise<(typeof schema.auditLog.$inferSelect)[]> {
  return getDb().select().from(schema.auditLog).orderBy(desc(schema.auditLog.at), desc(schema.auditLog.id)).limit(limit);
}
