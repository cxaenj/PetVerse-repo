/**
 * Staff session auth. Edge-safe: uses only Web Crypto (crypto.subtle), no Node imports,
 * because middleware.ts runs on the edge runtime.
 *
 * Token = "<issuedAtMs>.<hex HMAC-SHA256(secret, 'pv_staff:' + issuedAtMs)>".
 * Secret = STAFF_PASSCODE + fixed salt (acceptable for a local prototype); changing the
 * passcode invalidates every session.
 */
export const STAFF_COOKIE = "pv_staff";
export const SESSION_TTL_S = 12 * 60 * 60;
const SALT = ":petverse-staff-session-v1";

const enc = new TextEncoder();

function passcode(): string | null {
  const p = process.env.STAFF_PASSCODE;
  return p && p.length > 0 ? p : null;
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(message)));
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

/** Compare a submitted passcode to STAFF_PASSCODE. Both are HMAC'd first so the compare is fixed-length. */
export async function passcodeMatches(input: string): Promise<boolean> {
  const p = passcode();
  if (!p) return false;
  const [a, b] = await Promise.all([hmacHex(p + SALT, `pc:${input}`), hmacHex(p + SALT, `pc:${p}`)]);
  return constantTimeEqual(a, b);
}

export async function createStaffToken(issuedAt = Date.now()): Promise<string> {
  const p = passcode();
  if (!p) throw new Error("STAFF_PASSCODE is not set");
  return `${issuedAt}.${await hmacHex(p + SALT, `pv_staff:${issuedAt}`)}`;
}

export async function verifyStaffToken(token: string | null | undefined, now = Date.now()): Promise<boolean> {
  const p = passcode();
  if (!p || !token) return false;
  const m = /^(\d{1,15})\.([0-9a-f]{64})$/.exec(token);
  if (!m) return false;
  const issuedAt = Number(m[1]);
  if (issuedAt > now + 60_000 || now - issuedAt > SESSION_TTL_S * 1000) return false;
  return constantTimeEqual(m[2], await hmacHex(p + SALT, `pv_staff:${issuedAt}`));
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

export async function isStaffRequest(req: Request): Promise<boolean> {
  return verifyStaffToken(readCookie(req.headers.get("cookie"), STAFF_COOKIE));
}

function cookieAttrs(req: Request, maxAge: number): string {
  const secure = new URL(req.url).protocol === "https:" ? "; Secure" : "";
  return `Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export const sessionCookie = (req: Request, token: string) =>
  `${STAFF_COOKIE}=${encodeURIComponent(token)}; ${cookieAttrs(req, SESSION_TTL_S)}`;

export const clearedCookie = (req: Request) => `${STAFF_COOKIE}=; ${cookieAttrs(req, 0)}`;

export const unauthorized = () =>
  Response.json({ error: "staff login required" }, { status: 401, headers: { "cache-control": "no-store" } });
