import { describe, it, expect, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { schema, type DB } from "@/db/client";
import { POST as assign } from "@/app/api/tags/assign/route";
import { STAFF_COOKIE } from "@/server/auth";
import { freshDb, staffToken } from "./helpers";

let db: DB;
let mingming: number;

beforeEach(async () => {
  ({ db, mingming } = await freshDb());
});

async function req(body: unknown, staff = true) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (staff) headers.cookie = `${STAFF_COOKIE}=${encodeURIComponent(await staffToken())}`;
  return new Request("http://localhost/api/tags/assign", { method: "POST", headers, body: JSON.stringify(body) });
}

const tag = async (uid: string) => (await db.select().from(schema.tags).where(eq(schema.tags.uid, uid)))[0];

describe("POST /api/tags/assign", () => {
  it("assigns a new tag (normalised) to a pet and sets registered_at", async () => {
    const res = await assign(await req({ uid: "04:f1:a2:b3", pet_id: mingming }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ uid: "04F1A2B3", pet_id: mingming });
    expect(await tag("04F1A2B3")).toMatchObject({ pet_id: mingming });
    expect((await tag("04F1A2B3"))!.registered_at).toBeTruthy();
  });
  it("unassigns a tag", async () => {
    const res = await assign(await req({ uid: "04A1B2C3", pet_id: null }));
    expect(res.status).toBe(200);
    expect(await tag("04A1B2C3")).toMatchObject({ pet_id: null, registered_at: null });
  });
  it("returns 404 for an unknown pet", async () => {
    expect((await assign(await req({ uid: "04A1B2C3", pet_id: 999 }))).status).toBe(404);
  });
  it("returns 400 for a bad uid", async () => {
    expect((await assign(await req({ uid: "zz", pet_id: mingming }))).status).toBe(400);
  });
  it("returns 401 without a staff cookie", async () => {
    expect((await assign(await req({ uid: "04A1B2C3", pet_id: null }, false))).status).toBe(401);
  });
});
