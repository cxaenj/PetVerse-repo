import { describe, it, expect } from "vitest";
import {
  mulberry32,
  noiseAmplitude,
  makeWeightSampler,
  stableCount,
  isStable,
  readyToSave,
  makeMeasurementId,
  parseArgs,
  defaultKey,
  SEEDED_UIDS,
  classifyAck,
  retryOnNetworkError,
  isNetworkError,
} from "../../scripts/lib/fake-device-core";
import { MeasurementSchema } from "@/contracts/device";

describe("mulberry32", () => {
  it("is deterministic for a seed", () => {
    const a = mulberry32(42), b = mulberry32(42);
    for (let i = 0; i < 5; i++) expect(a()).toBe(b());
  });
  it("differs across seeds and stays in [0,1)", () => {
    const a = mulberry32(1), b = mulberry32(2);
    const xs = Array.from({ length: 100 }, () => a());
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(a()).not.toBe(b());
  });
});

describe("noiseAmplitude", () => {
  it("starts at 0.2 and shrinks to 0.01 by sample 12", () => {
    expect(noiseAmplitude(0)).toBeCloseTo(0.2, 9);
    expect(noiseAmplitude(11)).toBeCloseTo(0.01, 9);
  });
  it("is monotonically non-increasing and floors at 0.01", () => {
    for (let i = 1; i < 30; i++) expect(noiseAmplitude(i)).toBeLessThanOrEqual(noiseAmplitude(i - 1));
    expect(noiseAmplitude(50)).toBeCloseTo(0.01, 9);
  });
});

describe("makeWeightSampler", () => {
  it("keeps every sample within the noise band around the target", () => {
    const next = makeWeightSampler(4.3, mulberry32(7));
    for (let i = 0; i < 40; i++) {
      const w = next();
      expect(Math.abs(w - 4.3)).toBeLessThanOrEqual(noiseAmplitude(i) + 1e-9);
    }
  });
  it("is reproducible with the same seed", () => {
    const a = makeWeightSampler(4.3, mulberry32(3)), b = makeWeightSampler(4.3, mulberry32(3));
    for (let i = 0; i < 12; i++) expect(a()).toBe(b());
  });
  it("settles with no residual bias (tail mean within 0.01 of target)", () => {
    const next = makeWeightSampler(4.3, mulberry32(5));
    const xs = Array.from({ length: 60 }, () => next()).slice(20);
    expect(Math.abs(xs.reduce((s, x) => s + x, 0) / xs.length - 4.3)).toBeLessThan(0.01);
  });
  it("reaches stability within 20 samples", () => {
    const next = makeWeightSampler(4.3, mulberry32(99));
    const window: number[] = [];
    let n = 0;
    while (!isStable(window) && n < 20) { window.push(next()); n++; }
    expect(isStable(window)).toBe(true);
  });
});

describe("stableCount / isStable (firmware rule)", () => {
  it("8 samples at 4.30 +/- 0.01 are stable", () => {
    const s = [4.30, 4.31, 4.29, 4.30, 4.31, 4.29, 4.30, 4.30];
    expect(stableCount(s)).toBe(8);
    expect(isStable(s)).toBe(true);
  });
  it("8 samples at 0.1 are not stable (mean below 0.2)", () => {
    const s = Array(8).fill(0.1);
    expect(stableCount(s)).toBe(8);
    expect(isStable(s)).toBe(false);
  });
  it("only looks at the last 8 samples", () => {
    const s = [9, 9, 9, ...Array(8).fill(4.3)];
    expect(stableCount(s)).toBe(8);
  });
  it("a spike resets the count to the samples after it", () => {
    const s = [4.3, 4.3, 4.3, 4.3, 4.3, 5.0, 4.3, 4.3];
    expect(stableCount(s)).toBeLessThan(8);
    expect(isStable(s)).toBe(false);
  });
  it("a newest-sample spike gives 0", () => {
    expect(stableCount([4.3, 4.3, 4.3, 4.3, 4.3, 4.3, 4.3, 6.0])).toBe(0);
  });
  it("fewer than 8 samples cannot be stable", () => {
    const s = Array(5).fill(4.3);
    expect(stableCount(s)).toBe(5);
    expect(isStable(s)).toBe(false);
  });
  it("empty window is 0", () => expect(stableCount([])).toBe(0));
});

describe("readyToSave", () => {
  it("needs 12 samples even when the last 8 are stable", () => {
    expect(readyToSave(Array(8).fill(4.3))).toBe(false);
    expect(readyToSave(Array(12).fill(4.3))).toBe(true);
    expect(readyToSave([...Array(11).fill(4.3), 9])).toBe(false);
  });
  it("sampler output saved this way lands within 0.03 kg of target", () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const next = makeWeightSampler(4.3, mulberry32(seed));
      const w: number[] = [];
      while (!readyToSave(w) && w.length < 40) w.push(next());
      expect(readyToSave(w)).toBe(true);
      const mean = w.slice(-8).reduce((a, b) => a + b, 0) / 8;
      expect(Math.abs(mean - 4.3)).toBeLessThan(0.03);
    }
  });
});

describe("makeMeasurementId", () => {
  it("formats device-boot-seq", () => expect(makeMeasurementId("petverse-01", 12, 3)).toBe("petverse-01-12-3"));
  it("satisfies the contract regex", () => {
    const id = makeMeasurementId("petverse-01", 9999, 1);
    expect(MeasurementSchema.shape.measurement_id.safeParse(id).success).toBe(true);
  });
  it("differs after a reboot", () => expect(makeMeasurementId("d", 1, 1)).not.toBe(makeMeasurementId("d", 2, 1)));
});

describe("defaultKey", () => {
  it("uses the pair for the device when present", () =>
    expect(defaultKey("petverse-02", "petverse-01:aaa,petverse-02:bbb")).toBe("bbb"));
  it("falls back to the first pair", () => expect(defaultKey("x", "petverse-01:aaa,petverse-02:bbb")).toBe("aaa"));
  it("falls back to dev-key-change-me", () => {
    expect(defaultKey("x", undefined)).toBe("dev-key-change-me");
    expect(defaultKey("x", "")).toBe("dev-key-change-me");
  });
});

describe("parseArgs", () => {
  it("has sensible defaults", () => {
    const o = parseArgs([], {}, () => 0.5);
    expect(o).toMatchObject({
      base: "http://localhost:3000", saveBase: "http://localhost:3000", device: "petverse-01",
      key: "dev-key-change-me", uid: "04A1B2C3", target: 4.3, targetGiven: false, carrier: false,
      retry: false, unknown: false, loop: 1, interval: 500, killTest: false,
    });
    expect(o.boot).toBeGreaterThanOrEqual(1);
    expect(o.boot).toBeLessThanOrEqual(9999);
  });
  it("random boot covers 1..9999", () => {
    expect(parseArgs([], {}, () => 0).boot).toBe(1);
    expect(parseArgs([], {}, () => 0.99999999).boot).toBe(9999);
  });
  it("parses every flag", () => {
    const o = parseArgs(
      ["--base", "http://h:1/", "--device", "dev-9", "--key", "k", "--uid", "04b7c8d9", "--target", "12.5",
        "--carrier", "--retry", "--loop", "3", "--interval", "50", "--boot", "77", "--kill-test", "--save-base", "http://s:2"],
      { DEVICE_KEYS: "a:b" },
    );
    expect(o).toMatchObject({
      base: "http://h:1", saveBase: "http://s:2", device: "dev-9", key: "k", uid: "04b7c8d9", target: 12.5,
      targetGiven: true, carrier: true, retry: true, loop: 3, interval: 50, boot: 77, killTest: true,
    });
  });
  it("accepts --flag=value form", () => expect(parseArgs(["--target=5"], {}).target).toBe(5));
  it("save-base defaults to base", () => expect(parseArgs(["--base", "http://x:1"], {}).saveBase).toBe("http://x:1"));
  it("takes the key from DEVICE_KEYS", () => expect(parseArgs([], { DEVICE_KEYS: "petverse-01:sekret" }).key).toBe("sekret"));
  it("rejects unknown flags", () => expect(() => parseArgs(["--nope"], {})).toThrow(/unknown/i));
  it("rejects bad numbers", () => {
    expect(() => parseArgs(["--target", "abc"], {})).toThrow(/target/);
    expect(() => parseArgs(["--loop", "0"], {})).toThrow(/loop/);
    expect(() => parseArgs(["--boot", "-1"], {})).toThrow(/boot/);
  });
  it("rejects a missing value", () => expect(() => parseArgs(["--uid"], {})).toThrow(/uid/));
  it("parses --help", () => expect(parseArgs(["--help"], {}).help).toBe(true));
});

describe("SEEDED_UIDS", () => {
  it("lists the five seeded tags", () =>
    expect(SEEDED_UIDS).toEqual(["04A1B2C3", "04B7C8D9", "04C1D2E3", "04D4E5F6", "04E7F8A9"]));
});

describe("classifyAck", () => {
  const ack = (dup: boolean) => ({ saved: true, measurement_id: "m-1-1", duplicate: dup });
  it("201 new is ok on the first send", () => expect(classifyAck(201, ack(false), "first")).toEqual({ ok: true }));
  it("200 duplicate is required on a retry send", () => {
    expect(classifyAck(200, ack(true), "duplicate")).toEqual({ ok: true });
    expect(classifyAck(201, ack(false), "duplicate").ok).toBe(false);
  });
  it("first send must not be a duplicate", () => expect(classifyAck(200, ack(true), "first").ok).toBe(false));
  it("either is fine after a network failure", () => {
    expect(classifyAck(201, ack(false), "either").ok).toBe(true);
    expect(classifyAck(200, ack(true), "either").ok).toBe(true);
  });
  it("non-2xx and mismatched ids fail", () => {
    expect(classifyAck(409, { error: "visit closed" }, "first").ok).toBe(false);
    expect(classifyAck(201, { saved: true, measurement_id: "other", duplicate: false }, "first", "m-1-1").ok).toBe(false);
  });
});

describe("isNetworkError", () => {
  it("detects fetch failures", () => {
    expect(isNetworkError(new TypeError("fetch failed"))).toBe(true);
    expect(isNetworkError(Object.assign(new Error("x"), { cause: { code: "ECONNREFUSED" } }))).toBe(true);
    expect(isNetworkError(Object.assign(new Error("t"), { name: "TimeoutError" }))).toBe(true);
    expect(isNetworkError(new Error("boom"))).toBe(false);
  });
});

describe("retryOnNetworkError", () => {
  const netErr = () => new TypeError("fetch failed");
  it("retries network errors with the same call and returns the result", async () => {
    let calls = 0; const fails: number[] = []; const sleeps: number[] = [];
    const r = await retryOnNetworkError(async () => { calls++; if (calls < 3) throw netErr(); return "ok"; }, {
      retries: 10, delayMs: 2000, sleep: async (ms) => { sleeps.push(ms); }, onFail: (n) => fails.push(n),
    });
    expect(r).toBe("ok");
    expect(calls).toBe(3);
    expect(fails).toEqual([1, 2]);
    expect(sleeps).toEqual([2000, 2000]);
  });
  it("gives up after the retry budget", async () => {
    let calls = 0;
    await expect(retryOnNetworkError(async () => { calls++; throw netErr(); }, {
      retries: 10, delayMs: 0, sleep: async () => {}, onFail: () => {},
    })).rejects.toThrow(/fetch failed/);
    expect(calls).toBe(11);
  });
  it("does not retry non-network errors", async () => {
    let calls = 0;
    await expect(retryOnNetworkError(async () => { calls++; throw new Error("bad"); }, {
      retries: 10, delayMs: 0, sleep: async () => {}, onFail: () => {},
    })).rejects.toThrow("bad");
    expect(calls).toBe(1);
  });
});
