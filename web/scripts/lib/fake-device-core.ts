/**
 * Pure logic for scripts/fake-device.ts (no I/O), unit-tested in tests/fake-device/core.test.ts.
 * The stability rule mirrors the firmware StabilityWindow (Task C1).
 */

export const SEEDED_UIDS = ["04A1B2C3", "04B7C8D9", "04C1D2E3", "04D4E5F6", "04E7F8A9"] as const;
export const UNKNOWN_UID = "0499AA11";
export const DEFAULT_KEY = "dev-key-change-me";

export const WINDOW = 8;
export const STABLE_TOLERANCE_KG = 0.05;
export const MIN_STABLE_KG = 0.2;

const NOISE_START = 0.2;
const NOISE_END = 0.01;
const NOISE_SAMPLES = 12;

/** Small seedable PRNG returning floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Noise half-width (kg) for sample i: 0.2 at i=0, shrinking geometrically to 0.01 at i=11, then flat. */
export function noiseAmplitude(i: number): number {
  const k = Math.min(Math.max(i, 0), NOISE_SAMPLES - 1) / (NOISE_SAMPLES - 1);
  return NOISE_START * Math.pow(NOISE_END / NOISE_START, k);
}

/**
 * Returns a function yielding successive weights that settle onto `target`.
 * Each sample is target + bias + u * (amp - bias), u in [-1, 1), bias = 0.6 * (amp - 0.01):
 * the scale overshoots (pet stepping on), then settles to pure ±0.01 noise. Always within ±amp(i).
 */
export function makeWeightSampler(target: number, rng: () => number): () => number {
  let i = 0;
  return () => {
    const amp = noiseAmplitude(i++);
    const u = rng() * 2 - 1;
    const bias = 0.6 * (amp - NOISE_END); // overshoot that fades out completely
    return target + bias + u * (amp - bias);
  };
}

/**
 * Firmware rule: over the last 8 samples, count consecutive samples (newest first)
 * within ±0.05 kg of the window mean. 0..8.
 */
export function stableCount(samples: readonly number[]): number {
  const w = samples.slice(-WINDOW);
  if (w.length === 0) return 0;
  const mean = w.reduce((s, x) => s + x, 0) / w.length;
  let n = 0;
  for (let i = w.length - 1; i >= 0; i--) {
    if (Math.abs(w[i] - mean) <= STABLE_TOLERANCE_KG + 1e-9) n++;
    else break;
  }
  return n;
}

export function windowMean(samples: readonly number[]): number {
  const w = samples.slice(-WINDOW);
  return w.length ? w.reduce((s, x) => s + x, 0) / w.length : 0;
}

/** Stable only when all 8 samples agree and the mean is at least 0.2 kg. */
export function isStable(samples: readonly number[]): boolean {
  return stableCount(samples) === WINDOW && windowMean(samples) >= MIN_STABLE_KG;
}

/** The fake weighs through the whole 12-sample settling phase before it accepts a stable window. */
export const MIN_SAMPLES = NOISE_SAMPLES;
export function readyToSave(samples: readonly number[]): boolean {
  return samples.length >= MIN_SAMPLES && isStable(samples);
}

export function makeMeasurementId(deviceId: string, bootCount: number, seq: number): string {
  return `${deviceId}-${bootCount}-${seq}`;
}

/** Key for `device` from DEVICE_KEYS ("id:key,id:key"), else the first pair, else the dev default. */
export function defaultKey(device: string, deviceKeys: string | undefined): string {
  const pairs = (deviceKeys ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const i = p.indexOf(":");
      return i < 0 ? null : ([p.slice(0, i).trim(), p.slice(i + 1).trim()] as const);
    })
    .filter((p): p is readonly [string, string] => !!p && !!p[1]);
  return pairs.find(([id]) => id === device)?.[1] ?? pairs[0]?.[1] ?? DEFAULT_KEY;
}

export type Options = {
  base: string;
  saveBase: string;
  device: string;
  key: string;
  uid: string;
  target: number;
  targetGiven: boolean;
  carrier: boolean;
  retry: boolean;
  unknown: boolean;
  loop: number;
  interval: number;
  boot: number;
  killTest: boolean;
  help: boolean;
};

const BOOL_FLAGS = new Set(["carrier", "retry", "unknown", "kill-test", "help"]);
const VALUE_FLAGS = new Set(["base", "save-base", "device", "key", "uid", "target", "loop", "interval", "boot"]);

export function parseArgs(
  argv: readonly string[],
  env: Record<string, string | undefined>,
  rng: () => number = Math.random,
): Options {
  const raw = new Map<string, string | true>();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h") { raw.set("help", true); continue; }
    if (!a.startsWith("--")) throw new Error(`unexpected argument: ${a}`);
    const eq = a.indexOf("=");
    const name = eq >= 0 ? a.slice(2, eq) : a.slice(2);
    if (BOOL_FLAGS.has(name)) { raw.set(name, true); continue; }
    if (!VALUE_FLAGS.has(name)) throw new Error(`unknown flag: --${name}`);
    const v = eq >= 0 ? a.slice(eq + 1) : argv[++i];
    if (v === undefined || v === "" || (eq < 0 && v.startsWith("--"))) throw new Error(`--${name} needs a value`);
    raw.set(name, v);
  }
  const str = (k: string) => (typeof raw.get(k) === "string" ? (raw.get(k) as string) : undefined);
  const num = (k: string, ok: (n: number) => boolean, what: string): number | undefined => {
    const s = str(k);
    if (s === undefined) return undefined;
    const n = Number(s);
    if (!Number.isFinite(n) || !ok(n)) throw new Error(`--${k} must be ${what} (got "${s}")`);
    return n;
  };
  const int = (n: number) => Number.isInteger(n);

  const device = str("device") ?? "petverse-01";
  const base = (str("base") ?? "http://localhost:3000").replace(/\/+$/, "");
  const target = num("target", (n) => n > 0 && n <= 60, "a weight in kg, > 0 and <= 60");
  return {
    base,
    saveBase: (str("save-base") ?? base).replace(/\/+$/, ""),
    device,
    key: str("key") ?? defaultKey(device, env.DEVICE_KEYS),
    uid: str("uid") ?? SEEDED_UIDS[0],
    target: target ?? 4.3,
    targetGiven: target !== undefined,
    carrier: raw.has("carrier"),
    retry: raw.has("retry"),
    unknown: raw.has("unknown"),
    loop: num("loop", (n) => int(n) && n >= 1, "an integer >= 1") ?? 1,
    interval: num("interval", (n) => n >= 0, "milliseconds >= 0") ?? 500,
    boot: num("boot", (n) => int(n) && n >= 1, "an integer >= 1") ?? 1 + Math.floor(rng() * 9999),
    killTest: raw.has("kill-test"),
    help: raw.has("help"),
  };
}

export type AckExpectation = "first" | "duplicate" | "either";

/** Is this measurement response what we expected? first → 201 new; duplicate → 200 duplicate; either → both ok. */
export function classifyAck(
  status: number,
  body: unknown,
  expect: AckExpectation,
  measurementId?: string,
): { ok: true } | { ok: false; reason: string } {
  const b = (body ?? {}) as { saved?: unknown; measurement_id?: unknown; duplicate?: unknown; error?: unknown };
  if (status < 200 || status > 299) {
    return { ok: false, reason: `HTTP ${status}${typeof b.error === "string" ? ` ${b.error}` : ""}` };
  }
  if (b.saved !== true || typeof b.duplicate !== "boolean") return { ok: false, reason: `malformed ack ${JSON.stringify(body)}` };
  if (measurementId !== undefined && b.measurement_id !== measurementId) {
    return { ok: false, reason: `ack for ${String(b.measurement_id)}, expected ${measurementId}` };
  }
  const isNew = status === 201 && b.duplicate === false;
  const isDup = status === 200 && b.duplicate === true;
  if (expect === "first" && !isNew) return { ok: false, reason: `expected 201 duplicate:false, got ${status} duplicate:${b.duplicate}` };
  if (expect === "duplicate" && !isDup) return { ok: false, reason: `expected 200 duplicate:true, got ${status} duplicate:${b.duplicate}` };
  if (expect === "either" && !isNew && !isDup) return { ok: false, reason: `unexpected ${status} duplicate:${b.duplicate}` };
  return { ok: true };
}

/** fetch() rejects with TypeError("fetch failed"), an error carrying a socket error code, or a timeout. */
export function isNetworkError(e: unknown): boolean {
  if ((e as { name?: unknown } | null)?.name === "TimeoutError") return true;
  if (e instanceof TypeError && /fetch failed|network/i.test(e.message)) return true;
  const cause = (e as { cause?: { code?: unknown } } | null)?.cause;
  return typeof cause?.code === "string" && /^(E[A-Z]+|UND_ERR\w*)$/.test(cause.code);
}

/** Short description of a network error, e.g. "ECONNREFUSED 127.0.0.1:9". */
export function describeNetworkError(e: unknown): string {
  const cause = (e as { cause?: { code?: string; message?: string; address?: string; port?: number } } | null)?.cause;
  if (cause?.code) return [cause.code, cause.address && `${cause.address}${cause.port ? `:${cause.port}` : ""}`].filter(Boolean).join(" ");
  if (cause?.message) return cause.message;
  if ((e as { name?: unknown } | null)?.name === "TimeoutError") return "timeout";
  return e instanceof Error ? e.message : String(e);
}

/** Calls fn; on a network error calls onFail(attempt), sleeps and retries the same call up to `retries` times. */
export async function retryOnNetworkError<T>(
  fn: () => Promise<T>,
  o: { retries: number; delayMs: number; sleep: (ms: number) => Promise<void>; onFail: (attempt: number, e: unknown) => void },
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (!isNetworkError(e) || attempt > o.retries) throw e;
      o.onFail(attempt, e);
      await o.sleep(o.delayMs);
    }
  }
}
