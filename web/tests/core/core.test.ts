import { describe, it, expect } from "vitest";
import { normalizeUid } from "@/lib/uid";
import { meanAbsoluteError, spread, tagReadRate, associationAccuracy, absError } from "@/lib/metrics";
import { publish, subscribe, listenerCount } from "@/lib/bus";
import { MeasurementSchema, ScanSchema } from "@/contracts/device";

describe("normalizeUid", () => {
  it("uppercases and strips separators", () => expect(normalizeUid("de:ad:be:ef")).toBe("DEADBEEF"));
  it("accepts spaces and dashes", () => expect(normalizeUid("04 a1-b2 c3")).toBe("04A1B2C3"));
  it("rejects non-hex", () => expect(normalizeUid("xyz")).toBeNull());
  it("rejects too short", () => expect(normalizeUid("ABC")).toBeNull());
  it("rejects too long", () => expect(normalizeUid("A".repeat(22))).toBeNull());
});

describe("metrics", () => {
  it("absError", () => expect(absError(1, 1.02)).toBeCloseTo(0.02, 6));
  it("MAE", () =>
    expect(meanAbsoluteError([{ reference_kg: 1, measured_kg: 1.02 }, { reference_kg: 2, measured_kg: 1.97 }])).toBeCloseTo(0.025, 6));
  it("MAE of none is null", () => expect(meanAbsoluteError([])).toBeNull());
  it("spread", () => expect(spread([1, 1.01, 0.99])).toBeCloseTo(0.02, 6));
  it("spread of none is null", () => expect(spread([])).toBeNull());
  it("tagReadRate", () => expect(tagReadRate([{ matched: true }, { matched: false }], 2)).toBe(50));
  it("tagReadRate zero attempts is null", () => expect(tagReadRate([], 0)).toBeNull());
  it("associationAccuracy", () => expect(associationAccuracy(9, 10)).toBe(90));
});

describe("bus", () => {
  it("unsubscribes", () => {
    const got: string[] = [];
    const before = listenerCount();
    const off = subscribe((e) => got.push(e.type));
    publish({ type: "saved", measurement_id: "x-1-1", pet_id: 1, visit_id: 1, weight_kg: 4.3, tare_mode: "empty", held: false, at: "t" });
    off();
    expect(got).toEqual(["saved"]);
    expect(listenerCount()).toBe(before);
  });
});

describe("contracts", () => {
  const ok = { measurement_id: "petverse-01-1-1", pet_id: 1, visit_id: 1, device_id: "petverse-01", weight_kg: 4.3, tare_mode: "empty" };
  it("accepts a valid measurement", () => expect(MeasurementSchema.safeParse(ok).success).toBe(true));
  it("rejects zero weight", () => expect(MeasurementSchema.safeParse({ ...ok, weight_kg: 0 }).success).toBe(false));
  it("rejects over 60 kg", () => expect(MeasurementSchema.safeParse({ ...ok, weight_kg: 61 }).success).toBe(false));
  it("rejects bad id", () => expect(MeasurementSchema.safeParse({ ...ok, measurement_id: "a b" }).success).toBe(false));
  it("normalizes scan uid", () => {
    const r = ScanSchema.safeParse({ device_id: "petverse-01", uid: "04:a1:b2:c3" });
    expect(r.success && r.data.uid).toBe("04A1B2C3");
  });
});
