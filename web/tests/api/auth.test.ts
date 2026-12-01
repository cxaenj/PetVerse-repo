import { describe, it, expect, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { POST as login } from "@/app/api/login/route";
import { POST as logout } from "@/app/api/logout/route";
import { middleware } from "@/middleware";
import { STAFF_COOKIE, createSessionToken, readSessionToken, verifyStaffToken } from "@/server/auth";
import { hashPassword, verifyPassword } from "@/server/users";
import { freshDb } from "./helpers";

beforeEach(async () => {
  await freshDb();
});

const loginReq = (email: unknown, password: unknown) =>
  new Request("http://localhost/api/login", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }),
  });

function cookieFrom(res: Response): string {
  return (res.headers.get("set-cookie") ?? "").split(";")[0];
}

const mw = (path: string, cookie?: string) =>
  middleware(new NextRequest(`http://localhost${path}`, { headers: cookie ? { cookie } : {} }));

async function signIn(email: string) {
  return cookieFrom(await login(loginReq(email, "letmein")));
}

describe("passwords", () => {
  it("hashes with a salt and verifies", async () => {
    const a = hashPassword("hunter22");
    expect(a).toMatch(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
    expect(hashPassword("hunter22")).not.toBe(a);
    expect(verifyPassword("hunter22", a)).toBe(true);
    expect(verifyPassword("hunter23", a)).toBe(false);
    expect(verifyPassword("x", "garbage")).toBe(false);
  });
});

describe("session token", () => {
  it("carries the user id and role", async () => {
    expect(await readSessionToken(await createSessionToken(7, "vet"))).toMatchObject({ userId: 7, role: "vet" });
  });
  it("rejects a token whose role was edited", async () => {
    const t = await createSessionToken(7, "assistant");
    expect(await verifyStaffToken(t.replace(".assistant.", ".admin."))).toBe(false);
  });
  it("rejects a token signed with another secret", async () => {
    const t = await createSessionToken(1, "admin");
    process.env.STAFF_PASSCODE = "other";
    expect(await verifyStaffToken(t)).toBe(false);
  });
  it("rejects an expired token", async () => {
    expect(await verifyStaffToken(await createSessionToken(1, "admin", Date.now() - 13 * 3600_000))).toBe(false);
  });
  it("rejects garbage", async () => {
    for (const t of ["", "abc", undefined, "1.admin.123.deadbeef"]) expect(await verifyStaffToken(t)).toBe(false);
  });
});

describe("POST /api/login", () => {
  it("signs in by email and password and reports the role and home page", async () => {
    const res = await login(loginReq("Vet@PetVerse.local ", "letmein"));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, role: "vet", home: "/app/queue" });
    const sc = res.headers.get("set-cookie") ?? "";
    expect(sc).toMatch(/^pv_staff=/);
    expect(sc).toMatch(/HttpOnly/i);
    expect(sc).toMatch(/SameSite=Lax/i);
    const token = decodeURIComponent(cookieFrom(res).slice(`${STAFF_COOKIE}=`.length));
    expect(await readSessionToken(token)).toMatchObject({ role: "vet" });
  });
  it.each([["assistant@petverse.local", "/app/live"], ["admin@petverse.local", "/app/admin"]])("sends %s to %s", async (email, home) => {
    expect(await (await login(loginReq(email, "letmein"))).json()).toMatchObject({ home });
  });
  it("returns 401 and no cookie on a wrong password or unknown email", async () => {
    for (const [e, p] of [["vet@petverse.local", "nope"], ["nobody@petverse.local", "letmein"]]) {
      const res = await login(loginReq(e, p));
      expect(res.status).toBe(401);
      expect(res.headers.get("set-cookie")).toBeNull();
    }
  });
  it("returns 400 on a bad body", async () => {
    expect((await login(loginReq(undefined, "x"))).status).toBe(400);
  });
});

describe("POST /api/logout", () => {
  it("clears the cookie", async () => {
    const res = await logout(new Request("http://localhost/api/logout", { method: "POST" }));
    expect(res.headers.get("set-cookie")).toMatch(/pv_staff=;.*Max-Age=0/i);
  });
});

describe("middleware", () => {
  it("redirects /app pages to /login?next= without a cookie", async () => {
    const res = await mw("/app/pets?x=1");
    expect(res.status).toBe(307);
    const loc = new URL(res.headers.get("location")!);
    expect(loc.pathname).toBe("/login");
    expect(loc.searchParams.get("next")).toBe("/app/pets?x=1");
  });
  it.each(["/api/stream", "/api/tags/assign", "/api/visits/3/close", "/api/pets", "/api/validation/export", "/api/flags/1", "/api/admin/users", "/api/measurements/abc/action"])(
    "returns 401 JSON for %s without a cookie",
    async (p) => {
      const res = await mw(p);
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "staff login required" });
    },
  );
  it("lets an assistant use intake but not admin", async () => {
    const cookie = await signIn("assistant@petverse.local");
    expect((await mw("/app/live", cookie)).headers.get("x-middleware-next")).toBe("1");
    expect((await mw("/api/flags/1", cookie)).headers.get("x-middleware-next")).toBe("1");
    const page = await mw("/app/admin/users", cookie);
    expect(page.status).toBe(307);
    expect(new URL(page.headers.get("location")!).pathname).toBe("/app/live");
    expect((await mw("/api/admin/users", cookie)).status).toBe(403);
  });
  it("lets an admin into admin pages", async () => {
    const cookie = await signIn("admin@petverse.local");
    expect((await mw("/app/admin/users", cookie)).headers.get("x-middleware-next")).toBe("1");
  });
  it.each(["/api/stream/public", "/api/device/scan", "/api/measurements", "/login", "/"])("leaves %s open", async (p) => {
    expect((await mw(p)).headers.get("x-middleware-next")).toBe("1");
  });
});

describe("quick sign-in (dev only)", () => {
  const quickReq = (email: unknown) =>
    new Request("http://localhost/api/login/quick", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }),
    });

  it("signs in as a sample account and lands on its home", async () => {
    const { POST: quick } = await import("@/app/api/login/quick/route");
    const res = await quick(quickReq("vet@petverse.local"));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ role: "vet", home: "/app/queue" });
    const token = decodeURIComponent(cookieFrom(res).split("=")[1]);
    expect(await readSessionToken(token)).toMatchObject({ role: "vet" });
  });

  it("refuses any account that is not a sample account", async () => {
    const { POST: quick } = await import("@/app/api/login/quick/route");
    const { createUser } = await import("@/server/users");
    await createUser({ email: "real@clinic.ph", name: "Real", role: "admin", password: "secret123" });
    expect((await quick(quickReq("real@clinic.ph"))).status).toBe(403);
    expect((await quick(quickReq("nobody@petverse.local"))).status).toBe(403);
  });

  it("is off in production and when QUICK_LOGIN=0", async () => {
    const { POST: quick } = await import("@/app/api/login/quick/route");
    const env = process.env as Record<string, string | undefined>;
    const prev = env.NODE_ENV;
    try {
      env.NODE_ENV = "production";
      expect((await quick(quickReq("admin@petverse.local"))).status).toBe(404);
      env.NODE_ENV = prev;
      env.QUICK_LOGIN = "0";
      expect((await quick(quickReq("admin@petverse.local"))).status).toBe(404);
    } finally {
      env.NODE_ENV = prev;
      delete env.QUICK_LOGIN;
    }
  });
});
