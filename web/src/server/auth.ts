/**
 * Staff session auth. Edge-safe: uses only Web Crypto (crypto.subtle), no Node imports,
 * because middleware.ts runs on the edge runtime.
 *
 * Token = "<userId>.<role>.<issuedAtMs>.<hex HMAC-SHA256(secret, 'pv_staff:<userId>.<role>.<issuedAtMs>')>".
 * Secret = SESSION_SECRET (or STAFF_PASSCODE when unset) + fixed salt. Changing it signs everyone out.
 * The role is carried in the token so middleware can gate pages without a database; a role change
 * takes effect at the next sign-in.
 */
export const STAFF_COOKIE = "pv_staff";
export const SESSION_TTL_S = 12 * 60 * 60;
const SALT = ":petverse-staff-session-v2";

export const ROLES = ["assistant", "vet", "admin"] as const;
export type Role = (typeof ROLES)[number];
export type Session = { userId: number; role: Role; issuedAt: number };

const enc = new TextEncoder();

function secret(): string | null {
  const s = process.env.SESSION_SECRET || process.env.STAFF_PASSCODE;
  return s && s.length > 0 ? s + SALT : null;
}

async function hmacHex(key: string, message: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(message)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Constant-time string comparison (length leak only). */
export function constantTimeEqual(a: string, b: string): boolean {
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  let diff = ab.length ^ bb.length;
  const n = Math.max(ab.length, bb.length);
  for (let i = 0; i < n; i++) diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  return diff === 0;
}

export async function createSessionToken(userId: number, role: Role, issuedAt = Date.now()): Promise<string> {
  const s = secret();
  if (!s) throw new Error("SESSION_SECRET or STAFF_PASSCODE must be set");
  const body = `${userId}.${role}.${issuedAt}`;
  return `${body}.${await hmacHex(s, `pv_staff:${body}`)}`;
}

export async function readSessionToken(token: string | null | undefined, now = Date.now()): Promise<Session | null> {
  const s = secret();
  if (!s || !token) return null;
  const m = /^(\d{1,9})\.(assistant|vet|admin)\.(\d{1,15})\.([0-9a-f]{64})$/.exec(token);
  if (!m) return null;
  const issuedAt = Number(m[3]);
  if (issuedAt > now + 60_000 || now - issuedAt > SESSION_TTL_S * 1000) return null;
  const ok = constantTimeEqual(m[4], await hmacHex(s, `pv_staff:${m[1]}.${m[2]}.${m[3]}`));
  return ok ? { userId: Number(m[1]), role: m[2] as Role, issuedAt } : null;
}

export async function verifyStaffToken(token: string | null | undefined, now = Date.now()): Promise<boolean> {
  return (await readSessionToken(token, now)) !== null;
}

/** Read one cookie from a Cookie header. */
export function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

export async function getSession(req: Request): Promise<Session | null> {
  return readSessionToken(readCookie(req.headers.get("cookie"), STAFF_COOKIE));
}

export async function isStaffRequest(req: Request): Promise<boolean> {
  return (await getSession(req)) !== null;
}

/** Which roles may open each staff area. Anything not listed is open to every signed-in role. */
export const AREA_ROLES: { prefix: string; roles: readonly Role[] }[] = [
  { prefix: "/app/admin", roles: ["admin"] },
  { prefix: "/api/admin", roles: ["admin"] },
  { prefix: "/api/validation", roles: ["admin"] },
];

export function roleAllowed(pathname: string, role: Role): boolean {
  const rule = AREA_ROLES.find((r) => pathname === r.prefix || pathname.startsWith(`${r.prefix}/`));
  return !rule || rule.roles.includes(role);
}

/** Session if signed in with one of `roles`, otherwise the 401/403 Response to return. */
export async function requireRole(req: Request, roles: readonly Role[] = ROLES): Promise<{ session: Session } | { response: Response }> {
  const session = await getSession(req);
  if (!session) return { response: unauthorized() };
  if (!roles.includes(session.role)) return { response: forbidden() };
  return { session };
}

/** Where each role lands after signing in. */
export function homeFor(role: Role): string {
  return role === "vet" ? "/app/queue" : role === "admin" ? "/app/admin" : "/app/live";
}

function cookieAttrs(req: Request, maxAge: number): string {
  const secure = new URL(req.url).protocol === "https:" ? "; Secure" : "";
  return `Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export const sessionCookie = (req: Request, token: string) =>
  `${STAFF_COOKIE}=${encodeURIComponent(token)}; ${cookieAttrs(req, SESSION_TTL_S)}`;

export const clearedCookie = (req: Request) => `${STAFF_COOKIE}=; ${cookieAttrs(req, 0)}`;

const noStore = { "cache-control": "no-store" };

export const unauthorized = () => Response.json({ error: "staff login required" }, { status: 401, headers: noStore });
export const forbidden = () => Response.json({ error: "your role cannot do this" }, { status: 403, headers: noStore });
