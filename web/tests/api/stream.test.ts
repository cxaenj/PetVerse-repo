import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { publish, listenerCount } from "@/lib/bus";
import { GET as staffStream } from "@/app/api/stream/route";
import { GET as publicStream } from "@/app/api/stream/public/route";
import { STAFF_COOKIE } from "@/server/auth";
import { freshDb, staffToken } from "./helpers";

beforeEach(async () => {
  await freshDb();
});
afterEach(async () => {
  vi.useRealTimers();
});

const dec = new TextDecoder();

async function open(handler: (r: Request) => Response | Promise<Response>, path: string, cookie?: string) {
  const ac = new AbortController();
  const headers: Record<string, string> = cookie ? { cookie } : {};
  const res = await handler(new Request(`http://localhost${path}`, { signal: ac.signal, headers }));
  return { res, ac };
}

/** Read chunks until `until` matches the accumulated text. */
async function readUntil(res: Response, until: RegExp): Promise<string> {
  const reader = res.body!.getReader();
  let text = "";
  while (!until.test(text)) {
    const { value, done } = await reader.read();
    if (done) break;
    text += dec.decode(value);
  }
  reader.releaseLock();
  return text;
}

const staffCookie = async () => `${STAFF_COOKIE}=${encodeURIComponent(await staffToken())}`;

const liveEvt = { type: "live", device_id: "petverse-01", weight_kg: 4.31, stable: true, stable_count: 8, state: "STABLE", pet_id: 1 } as const;
const scanEvt = { type: "scan", device_id: "petverse-01", uid: "04A1B2C3", pet: { pet_id: 1, name: "Mingming", species: "cat", visit_id: 1, last_weight_kg: 4.3 }, at: "t" } as const;
const savedEvt = { type: "saved", measurement_id: "petverse-01-1-1", pet_id: 1, visit_id: 1, weight_kg: 4.31, tare_mode: "empty", held: false, at: "t" } as const;

describe("GET /api/stream", () => {
  it("requires a staff cookie", async () => {
    const before = listenerCount();
    const { res } = await open(staffStream, "/api/stream");
    expect(res.status).toBe(401);
    expect(listenerCount()).toBe(before);
  });

  it("streams every bus event as SSE data lines", async () => {
    const { res, ac } = await open(staffStream, "/api/stream", await staffCookie());
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/text\/event-stream/);
    publish(scanEvt);
    const text = await readUntil(res, /data: .*\n\n/);
    const line = text.split("\n").find((l) => l.startsWith("data: "))!;
    expect(JSON.parse(line.slice(6))).toEqual(scanEvt);
    ac.abort();
  });

  it("unsubscribes when the client disconnects", async () => {
    const before = listenerCount();
    const { ac } = await open(staffStream, "/api/stream", await staffCookie());
    expect(listenerCount()).toBe(before + 1);
    ac.abort();
    expect(listenerCount()).toBe(before);
  });

  it("sends a ping comment every 15 s", async () => {
    vi.useFakeTimers();
    const { res, ac } = await open(staffStream, "/api/stream", await staffCookie());
    vi.advanceTimersByTime(15_000);
    const text = await readUntil(res, /: ping\n\n/);
    expect(text).toContain(": ping\n\n");
    ac.abort();
  });
});

describe("GET /api/stream/public", () => {
  it("needs no cookie and only sends live and saved with weight fields", async () => {
    const before = listenerCount();
    const { res, ac } = await open(publicStream, "/api/stream/public");
    expect(res.status).toBe(200);
    publish(scanEvt);
    publish({ type: "heartbeat", device_id: "petverse-01", online: true, rssi: -50, parts: { rfid: true, hx711: true, tft: true }, state: "READY", at: "t" });
    publish(liveEvt);
    publish(savedEvt);
    const text = await readUntil(res, /"saved".*\n\n/);
    const data = text.split("\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)));
    expect(data).toEqual([
      { type: "live", weight_kg: 4.31, stable: true, stable_count: 8 },
      { type: "saved", weight_kg: 4.31 },
    ]);
    expect(text).not.toContain("Mingming");
    expect(text).not.toContain("04A1B2C3");
    ac.abort();
    expect(listenerCount()).toBe(before);
  });
});
