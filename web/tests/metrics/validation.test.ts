import { describe, expect, it } from "vitest";
import { schema } from "@/db/client";
import { buildValidationCsv, computeValidationSummary } from "@/server/validation";
import { freshDb } from "../api/helpers";

describe("validation metrics and CSV export", () => {
  it("formats CSV with the exact required header and 3-decimal abs error", async () => {
    const csv = buildValidationCsv([
      { test_id: "T04", reference_kg: 5.0, measured_kg: 5.02, at: "2026-11-30T10:00:00.000Z" },
      { test_id: "T04", reference_kg: 2.0, measured_kg: 1.975, at: "2026-11-30T10:01:00.000Z" },
    ]);
    const lines = csv.trim().split("\n");
    expect(lines[0]).toBe("test_id,reference_kg,measured_kg,abs_error_kg,at");
    expect(lines[1]).toBe("T04,5,5.02,0.020,2026-11-30T10:00:00.000Z");
    expect(lines[2]).toBe("T04,2,1.975,0.025,2026-11-30T10:01:00.000Z");
  });

  it("computes MAE, spread, tag read rate, and association accuracy from the DB", async () => {
    const { db, mingming, bantay } = await freshDb();
    await db.insert(schema.validationTests)
      .values({ test_id: "T04", title: "Weight accuracy", status: "pending", notes: "", evidence_url: "" });
    await db.insert(schema.validationTrials)
      .values([
        { test_id: "T04", reference_kg: 1.0, measured_kg: 1.02, notes: "" },
        { test_id: "T04", reference_kg: 2.0, measured_kg: 1.97, notes: "" },
      ]);
    await db.insert(schema.scanEvents)
      .values([
        { device_id: "petverse-01", uid: "04A1B2C3", matched_pet_id: mingming },
        { device_id: "petverse-01", uid: "04D4E5F6", matched_pet_id: bantay },
      ]);

    const summary = await computeValidationSummary();
    expect(summary.metrics.trial_count).toBe(2);
    expect(summary.metrics.mae_kg).toBeCloseTo(0.025, 5);
    expect(summary.metrics.spread_kg).toBeCloseTo(0.95, 5);
    expect(summary.metrics.scan_count).toBe(2);
    expect(summary.metrics.tag_read_pct).toBe(100);
    expect(summary.metrics.assoc_count).toBe(2);
    expect(summary.metrics.association_pct).toBe(100);
  });
});
