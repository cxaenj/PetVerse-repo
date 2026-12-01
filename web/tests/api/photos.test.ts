import { describe, it, expect, beforeEach, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { schema, type DB } from "@/db/client";
import { GET, PUT, DELETE } from "@/app/api/pets/[id]/photo/route";
import { STAFF_COOKIE } from "@/server/auth";
import { sniffPhoto } from "@/server/petPhotos";
import { freshDb, staffToken } from "./helpers";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pv-photos-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 9]);

let db: DB;
let mingming: number;

beforeEach(async () => {
  process.env.PET_PHOTO_DIR = dir;
  ({ db, mingming } = await freshDb());
});

async function req(method: string, body?: Uint8Array<ArrayBuffer>, staff = true, id = mingming) {
  const headers: Record<string, string> = { "content-type": "image/jpeg" };
  if (staff) headers.cookie = `${STAFF_COOKIE}=${encodeURIComponent(await staffToken())}`;
  return new Request(`http://localhost/api/pets/${id}/photo`, { method, headers, body });
}
const ctx = (id = mingming) => ({ params: Promise.resolve({ id: String(id) }) });
const photoCol = async () => (await db.select().from(schema.pets).where(eq(schema.pets.id, mingming)))[0]!.photo_updated_at;

describe("sniffPhoto", () => {
  it("detects JPEG, PNG and WebP by magic bytes", async () => {
    expect(sniffPhoto(JPEG)?.ext).toBe("jpg");
    expect(sniffPhoto(PNG)?.ext).toBe("png");
    expect(sniffPhoto(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))?.ext).toBe("webp");
    expect(sniffPhoto(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
  });
});

describe("/api/pets/[id]/photo", () => {
  it("requires staff", async () => {
    expect((await PUT(await req("PUT", JPEG, false), ctx())).status).toBe(401);
    expect((await GET(await req("GET", undefined, false), ctx())).status).toBe(401);
  });

  it("uploads, serves, replaces and deletes a photo", async () => {
    const up = await PUT(await req("PUT", JPEG), ctx());
    expect(up.status).toBe(200);
    expect(await photoCol()).toBeTruthy();

    const got = await GET(await req("GET"), ctx());
    expect(got.status).toBe(200);
    expect(got.headers.get("content-type")).toBe("image/jpeg");
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(JPEG);

    expect((await PUT(await req("PUT", PNG), ctx())).status).toBe(200);
    expect(fs.existsSync(path.join(dir, `${mingming}.jpg`))).toBe(false);
    expect((await GET(await req("GET"), ctx())).headers.get("content-type")).toBe("image/png");

    expect((await DELETE(await req("DELETE"), ctx())).status).toBe(200);
    expect(await photoCol()).toBeNull();
    expect((await GET(await req("GET"), ctx())).status).toBe(404);
  });

  it("rejects non-images, empty and oversized bodies", async () => {
    expect((await PUT(await req("PUT", new TextEncoder().encode("<svg/>")), ctx())).status).toBe(415);
    expect((await PUT(await req("PUT", new Uint8Array()), ctx())).status).toBe(400);
    const big = new Uint8Array(3 * 1024 * 1024 + 1);
    big.set(JPEG);
    expect((await PUT(await req("PUT", big), ctx())).status).toBe(413);
    expect(await photoCol()).toBeNull();
  });

  it("404s for an unknown pet and 400s for a bad id", async () => {
    expect((await PUT(await req("PUT", JPEG, true, 9999), ctx(9999))).status).toBe(404);
    expect((await PUT(await req("PUT", JPEG), { params: Promise.resolve({ id: "abc" }) })).status).toBe(400);
  });
});
