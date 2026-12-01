/**
 * PetVerse fake ESP32 intake device. Drives the device API (docs/api.md) so the web app can be
 * built and tested without hardware. Every request body is validated with the Zod schemas in
 * src/contracts/device.ts before it is sent.
 *
 * Usage (from web/):
 *   npx tsx scripts/fake-device.ts [flags]        (or: npm run fake-device -- [flags])
 *
 *   --base <url>       server (default http://localhost:3000)
 *   --device <id>      device id (default petverse-01)
 *   --key <k>          X-Device-Key (default: DEVICE_KEYS pair for the device, else first pair,
 *                      else dev-key-change-me; .env.local / .env are read if present)
 *   --uid <hex>        tag to scan (default 04A1B2C3)
 *   --target <kg>      weight to settle on (default: the pet's last weight, else 4.3)
 *   --carrier          send tare_mode "carrier"
 *   --retry            post the same measurement twice; the second must be 200 duplicate:true
 *   --unknown          scan unassigned uid 0499AA11, expect 404, then stop
 *   --loop <n>         repeat the flow n times over the seeded uids 04A1B2C3 (Lurie), 04B7C8D9 (Lucky)
 *   --interval <ms>    delay between live samples (default 500)
 *   --boot <n>         bootCount used in measurement ids (default random 1..9999)
 *   --kill-test        T08: save to --save-base; on a network error print
 *                      "FAILED (network) — retry with same id" and retry every 2 s, up to 10 times
 *   --save-base <url>  server for the measurement POST (default: --base)
 *
 * Examples:
 *   npx tsx scripts/fake-device.ts
 *   npx tsx scripts/fake-device.ts --uid 04B7C8D9 --target 28.4 --carrier
 *   npx tsx scripts/fake-device.ts --retry --boot 12
 *   npx tsx scripts/fake-device.ts --unknown
 *   npx tsx scripts/fake-device.ts --loop 5 --interval 200
 *   npx tsx scripts/fake-device.ts --kill-test      (stop/restart the server while it saves)
 *
 * Exits 0 on success, 1 on any unexpected status, invalid body or network error, 2 on bad flags.
 */
import type { z } from "zod";
import {
  HeartbeatSchema,
  LiveSchema,
  MeasurementSchema,
  ScanSchema,
  type IntakeState,
  type ScanFound,
} from "../src/contracts/device";
import {
  SEEDED_UIDS,
  UNKNOWN_UID,
  WINDOW,
  classifyAck,
  describeNetworkError,
  isNetworkError,
  readyToSave,
  makeMeasurementId,
  makeWeightSampler,
  mulberry32,
  parseArgs,
  retryOnNetworkError,
  stableCount,
  windowMean,
  type AckExpectation,
  type Options,
} from "./lib/fake-device-core";

const MAX_SAMPLES = 40;
const REQUEST_TIMEOUT_MS = 5000;
const KILL_RETRIES = 10;
const KILL_RETRY_DELAY_MS = 2000;

class FatalError extends Error {}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const round3 = (n: number) => Math.round(n * 1000) / 1000;
const kg = (n: number) => `${n.toFixed(3)} kg`;

function loadEnvFiles() {
  for (const f of [".env.local", ".env"]) {
    try { process.loadEnvFile(f); } catch { /* missing file is fine */ }
  }
}

type Reply = { status: number; body: unknown };

async function rawPost(base: string, path: string, key: string, body: unknown): Promise<Reply> {
  const res = await fetch(base + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Device-Key": key },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const text = await res.text();
  let parsed: unknown = text;
  try { parsed = text ? JSON.parse(text) : null; } catch { /* keep text */ }
  return { status: res.status, body: parsed };
}

/** Validate against the contract, then POST. Network errors become FatalError unless `rethrowNetwork`. */
async function post<S extends z.ZodType>(
  o: Options, path: string, schema: S, input: z.input<S>, opts: { base?: string; rethrowNetwork?: boolean } = {},
): Promise<Reply> {
  const check = schema.safeParse(input);
  if (!check.success) {
    throw new FatalError(`request body for ${path} fails the contract: ${check.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  }
  const base = opts.base ?? o.base;
  try {
    return await rawPost(base, path, o.key, check.data);
  } catch (e) {
    if (isNetworkError(e) && !opts.rethrowNetwork) {
      throw new FatalError(`network error on POST ${base}${path}: ${describeNetworkError(e)} (is the server running?)`);
    }
    throw e;
  }
}

function errText(r: Reply): string {
  const b = r.body as { error?: unknown } | null;
  return typeof b?.error === "string" ? b.error : JSON.stringify(r.body);
}

function expectStatus(what: string, r: Reply, ...ok: number[]) {
  if (!ok.includes(r.status)) {
    throw new FatalError(`${what}: expected ${ok.join("/")}, got ${r.status} ${errText(r)}${r.status === 401 ? " (check --key / DEVICE_KEYS)" : ""}`);
  }
}

async function heartbeat(o: Options) {
  const r = await post(o, "/api/device/heartbeat", HeartbeatSchema, {
    device_id: o.device, fw_version: "fake-0.1.0", ip: "127.0.0.1", rssi: -55,
    parts: { rfid: true, hx711: true, tft: true }, state: "READY",
  });
  console.log(`→ heartbeat READY  ← ${r.status}`);
  expectStatus("heartbeat", r, 200);
}

async function live(o: Options, state: IntakeState, weight: number, count: number, stable: boolean, petId: number | null) {
  const r = await post(o, "/api/device/live", LiveSchema, {
    device_id: o.device, weight_kg: round3(weight), stable, stable_count: count, state, pet_id: petId,
  });
  console.log(`→ live ${state.padEnd(9)} ${kg(round3(weight))}  count ${count}/${WINDOW}${stable ? " stable" : ""}  ← ${r.status}`);
  expectStatus(`live ${state}`, r, 200);
}

async function scan(o: Options, uid: string): Promise<Reply> {
  const r = await post(o, "/api/device/scan", ScanSchema, { device_id: o.device, uid });
  const b = r.body as Partial<ScanFound> & { unknown?: boolean; uid?: string };
  const tail = r.status === 200
    ? `${b.name} (${b.species}) visit ${b.visit_id}${b.last_weight_kg != null ? `, last ${kg(b.last_weight_kg)}` : ""}`
    : r.status === 404 ? `unknown tag ${b.uid ?? uid} - register` : errText(r);
  console.log(`→ scan ${uid}  ← ${r.status} ${tail}`);
  return r;
}

async function saveMeasurement(o: Options, body: z.input<typeof MeasurementSchema>, expect: AckExpectation, label: string) {
  const path = "/api/measurements";
  let r: Reply;
  let mode = expect;
  if (o.killTest) {
    r = await retryOnNetworkError(
      () => post(o, path, MeasurementSchema, body, { base: o.saveBase, rethrowNetwork: true }),
      {
        retries: KILL_RETRIES,
        delayMs: KILL_RETRY_DELAY_MS,
        sleep,
        onFail: (n, e) => {
          // The first request may have committed before the connection dropped, so a 200 duplicate is fine now.
          mode = "either";
          console.log(`  FAILED (network) — retry with same id  [${n}/${KILL_RETRIES}] ${describeNetworkError(e)}`);
        },
      },
    ).catch((e) => {
      if (isNetworkError(e)) throw new FatalError(`measurement ${body.measurement_id} not saved after ${KILL_RETRIES} retries: ${describeNetworkError(e)}`);
      throw e;
    });
  } else {
    r = await post(o, path, MeasurementSchema, body);
  }
  const b = r.body as { duplicate?: unknown };
  console.log(`→ ${label} ${body.measurement_id} ${kg(body.weight_kg)} ${body.tare_mode}  ← ${r.status} ${r.status < 300 ? `saved duplicate:${b.duplicate}` : errText(r)}`);
  const verdict = classifyAck(r.status, r.body, mode, body.measurement_id);
  if (!verdict.ok) throw new FatalError(`${label}: ${verdict.reason}`);
}

async function runOnce(o: Options, uid: string, seq: number, iteration: number) {
  await heartbeat(o);

  if (o.unknown) {
    const r = await scan(o, UNKNOWN_UID);
    expectStatus("scan of unassigned tag", r, 404);
    const b = r.body as { unknown?: unknown };
    if (b?.unknown !== true) throw new FatalError(`scan of unassigned tag: 404 body lacks unknown:true: ${JSON.stringify(r.body)}`);
    return;
  }

  const sr = await scan(o, uid);
  expectStatus(`scan ${uid}`, sr, 200);
  const pet = sr.body as ScanFound;
  if (typeof pet?.pet_id !== "number" || typeof pet?.visit_id !== "number") {
    throw new FatalError(`scan ${uid}: malformed 200 body ${JSON.stringify(sr.body)}`);
  }
  const target = o.targetGiven ? o.target : (pet.last_weight_kg ?? o.target);

  await live(o, "PET_SHOWN", 0, 0, false, pet.pet_id);
  await sleep(o.interval);

  const next = makeWeightSampler(target, mulberry32(o.boot * 1000 + iteration));
  const window: number[] = [];
  while (!readyToSave(window)) {
    if (window.length >= MAX_SAMPLES) throw new FatalError(`no stable reading after ${MAX_SAMPLES} samples`);
    const w = next();
    window.push(w);
    await live(o, "WEIGHING", w, stableCount(window), false, pet.pet_id);
    await sleep(o.interval);
  }
  const weight = round3(windowMean(window));
  await live(o, "STABLE", weight, WINDOW, true, pet.pet_id);

  const body = {
    measurement_id: makeMeasurementId(o.device, o.boot, seq),
    pet_id: pet.pet_id,
    visit_id: pet.visit_id,
    device_id: o.device,
    weight_kg: weight,
    tare_mode: o.carrier ? "carrier" : "empty",
  } as const;
  await saveMeasurement(o, body, "first", "save");
  if (o.retry) await saveMeasurement(o, body, "duplicate", "retry");

  await live(o, "SAVED", weight, WINDOW, true, pet.pet_id);
}

async function main() {
  loadEnvFiles();
  let o: Options;
  try {
    o = parseArgs(process.argv.slice(2), process.env);
  } catch (e) {
    console.error(`fake-device: ${(e as Error).message}\nRun with --help for usage.`);
    process.exit(2);
  }
  if (o.help) {
    const fs = await import("node:fs");
    const src = fs.readFileSync(process.argv[1], "utf8");
    console.log((src.match(/\/\*\*([\s\S]*?)\*\//)?.[1] ?? "").replace(/^ \* ?/gm, "").trim());
    return;
  }

  console.log(`fake-device ${o.device} boot ${o.boot} → ${o.base}${o.saveBase !== o.base ? ` (save → ${o.saveBase})` : ""}`);
  const runs = o.unknown ? 1 : o.loop;
  for (let i = 0; i < runs; i++) {
    const uid = runs > 1 ? SEEDED_UIDS[i % SEEDED_UIDS.length] : o.uid;
    if (runs > 1) console.log(`-- run ${i + 1}/${runs}`);
    await runOnce(o, uid, i + 1, i);
  }
  console.log("done");
}

main().catch((e) => {
  console.error(`fake-device: ERROR ${e instanceof FatalError ? e.message : (e as Error)?.stack ?? String(e)}`);
  process.exit(1);
});
