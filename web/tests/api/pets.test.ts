import { describe, it, expect, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { schema, type DB } from "@/db/client";
import { PATCH, GET } from "@/app/api/pets/[id]/route";
import { POST as createPet } from "@/app/api/pets/route";
import { STAFF_COOKIE, createStaffToken } from "@/server/auth";
import { freshDb } from "./helpers";

let db: DB;
let mingming: number;

beforeEach(() => {
  ({ db, mingming } = freshDb());
});

async function req(body: unknown, staff = true, method = "PATCH") {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (staff) headers.cookie = `${STAFF_COOKIE}=${encodeURIComponent(await createStaffToken())}`;
  return new Request(`http://localhost/api/pets/${mingming}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
}

describe("PATCH /api/pets/[id]", () => {
  it("updates pet details successfully", async () => {
    const res = await PATCH(
      await req({
        name: "Mingming Updated",
        species: "cat",
        breed: "Siamese Mix",
        sex: "female",
        birthdate: "2023-05-12",
        owner_name: "Sarah Jenkins",
        owner_phone: "555-0199",
        notes: "Needs gentle handling",
      }),
      { params: Promise.resolve({ id: String(mingming) }) },
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toMatchObject({
      id: mingming,
      name: "Mingming Updated",
      species: "cat",
      breed: "Siamese Mix",
      sex: "female",
      birthdate: "2023-05-12",
      owner_name: "Sarah Jenkins",
      owner_phone: "555-0199",
      notes: "Needs gentle handling",
    });

    const row = db.select().from(schema.pets).where(eq(schema.pets.id, mingming)).get();
    expect(row?.name).toBe("Mingming Updated");
    expect(row?.notes).toBe("Needs gentle handling");
  });

  it("safely handles null for optional fields without throwing validation errors", async () => {
    const res = await PATCH(
      await req({
        name: "Mingming",
        species: "cat",
        breed: null,
        sex: null,
        birthdate: null,
        owner_name: "Sarah Jenkins",
        owner_phone: null,
        notes: null,
      }),
      { params: Promise.resolve({ id: String(mingming) }) },
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.owner_phone).toBeNull();
    expect(json.breed).toBeNull();
    expect(json.notes).toBeNull();
  });

  it("returns 404 for non-existent pet", async () => {
    const res = await PATCH(
      await req({
        name: "Ghost",
        species: "dog",
        owner_name: "Nobody",
      }),
      { params: Promise.resolve({ id: "9999" }) },
    );
    expect(res.status).toBe(404);
  });

  it("returns 401 without staff auth", async () => {
    const res = await PATCH(
      await req({ name: "Hacked", species: "cat", owner_name: "Bad" }, false),
      { params: Promise.resolve({ id: String(mingming) }) },
    );
    expect(res.status).toBe(401);
  });

  it("returns 400 for invalid data with sanitized error", async () => {
    const res = await PATCH(
      await req({ name: "", species: "invalid-species", owner_name: "" }),
      { params: Promise.resolve({ id: String(mingming) }) },
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBeTruthy();
    expect(body.error).not.toContain("expected string, received null");
  });
});

describe("POST /api/pets", () => {
  it("allows creating a pet with null or empty owner_phone", async () => {
    const headers: Record<string, string> = {
      "content-type": "application/json",
      cookie: `${STAFF_COOKIE}=${encodeURIComponent(await createStaffToken())}`,
    };
    const res = await createPet(
      new Request("http://localhost/api/pets", {
        method: "POST",
        headers,
        body: JSON.stringify({
          name: "Whiskers",
          species: "cat",
          owner_name: "John Doe",
          owner_phone: null,
          notes: null,
        }),
      }),
    );
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.owner_phone).toBeNull();
  });
});

describe("GET /api/pets/[id]", () => {
  it("retrieves pet details", async () => {
    const res = await GET(new Request(`http://localhost/api/pets/${mingming}`), {
      params: Promise.resolve({ id: String(mingming) }),
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.id).toBe(mingming);
    expect(json.name).toBe("Mingming");
  });
});
