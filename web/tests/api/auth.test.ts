import { describe, it, expect, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { POST as login } from "@/app/api/login/route";
import { POST as logout } from "@/app/api/logout/route";
import { middleware } from "@/middleware";
import { STAFF_COOKIE, createStaffToken, verifyStaffToken } from "@/server/auth";

beforeEach(() => {
  process.env.STAFF_PASSCODE = "letmein";
});

const loginReq = (passcode: unknown) =>
  new Request("http://localhost/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ passcode }) });

function cookieFrom(res: Response): string {
  const raw = res.headers.get("set-cookie") ?? "";
  return raw.split(";")[0];
}

const mw = (path: string, cookie?: string) =>
  middleware(new NextRequest(`http://localhost${path}`, { headers: cookie ? { cookie } : {} }));

describe("staff token", () => {
  it("verifies a fresh token", async () => {
    expect(await verifyStaffToken(await createStaffToken())).toBe(true);
  });
  it("rejects a tampered token", async () => {
    const t = await createStaffToken();
    expect(await verifyStaffToken(t.slice(0, -1) + (t.endsWith("0") ? "1" : "0"))).toBe(false);
  });
  it("rejects a token signed with another passcode", async () => {
    const t = await createStaffToken();
    process.env.STAFF_PASSCODE = "other";
    expect(await verifyStaffToken(t)).toBe(false);
  });
  it("rejects an expired token", async () => {
    const t = await createStaffToken(Date.now() - 13 * 3600_000);
    expect(await verifyStaffToken(t)).toBe(false);
  });
  it("rejects garbage", async () => {
    expect(await verifyStaffToken("")).toBe(false);
    expect(await verifyStaffToken("abc")).toBe(false);
    expect(await verifyStaffToken(undefined)).toBe(false);
  });
});

describe("POST /api/login", () => {
  it("sets an httpOnly SameSite=Lax pv_staff cookie on the right passcode", async () => {
    const res = await login(loginReq("letmein"));
    expect(res.status).toBe(200);
    const sc = res.headers.get("set-cookie") ?? "";
    expect(sc).toMatch(/^pv_staff=/);
    expect(sc).toMatch(/HttpOnly/i);
    expect(sc).toMatch(/SameSite=Lax/i);
    expect(sc).toMatch(/Path=\//);
    const token = cookieFrom(res).slice(`${STAFF_COOKIE}=`.length);
    expect(await verifyStaffToken(decodeURIComponent(token))).toBe(true);
  });
  it("returns 401 and no cookie on a wrong passcode", async () => {
    const res = await login(loginReq("nope"));
    expect(res.status).toBe(401);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(await res.json()).toHaveProperty("error");
  });
  it("returns 400 without a passcode", async () => {
    expect((await login(loginReq(undefined))).status).toBe(400);
  });
  it("fails closed when STAFF_PASSCODE is unset", async () => {
    delete process.env.STAFF_PASSCODE;
    expect((await login(loginReq(""))).status).toBe(401);
  });
});

describe("POST /api/logout", () => {
  it("clears the cookie", async () => {
    const res = await logout(new Request("http://localhost/api/logout", { method: "POST" }));
    expect(res.status).toBe(200);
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
  it.each(["/api/stream", "/api/tags/assign", "/api/visits/3/close", "/api/pets", "/api/validation/export"])(
    "returns 401 JSON for %s without a cookie",
    async (p) => {
      const res = await mw(p);
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "staff login required" });
    },
  );
  it("returns 401 for a forged cookie", async () => {
    expect((await mw("/api/stream", `${STAFF_COOKIE}=123.deadbeef`)).status).toBe(401);
  });
  it("lets a signed-in staff member through", async () => {
    const cookie = cookieFrom(await login(loginReq("letmein")));
    const a = await mw("/app/live", cookie);
    expect(a.status).toBe(200);
    expect(a.headers.get("x-middleware-next")).toBe("1");
    expect((await mw("/api/tags/assign", cookie)).headers.get("x-middleware-next")).toBe("1");
  });
  it.each(["/api/stream/public", "/api/device/scan", "/api/measurements", "/login", "/"])("leaves %s open", async (p) => {
    const res = await mw(p);
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });
});
