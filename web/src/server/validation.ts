import { isNotNull } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { absError, associationAccuracy, meanAbsoluteError, spread } from "@/lib/metrics";
import { getPublicMetrics, getValidation } from "@/server/queries";

export function buildValidationCsv(
  trials: { test_id: string; reference_kg: number; measured_kg: number; at: string }[],
): string {
  const header = "test_id,reference_kg,measured_kg,abs_error_kg,at";
  const rows = trials.map((t) => {
    const err = absError(t.reference_kg, t.measured_kg).toFixed(3);
    return `${t.test_id},${t.reference_kg},${t.measured_kg},${err},${t.at}`;
  });
  return [header, ...rows].join("\n") + "\n";
}

export function computeValidationSummary() {
  const { tests, trials } = getValidation();
  const publicMetrics = getPublicMetrics();
  const db = getDb();

  const allScans = db
    .select({
      uid: schema.scanEvents.uid,
      matched_pet_id: schema.scanEvents.matched_pet_id,
    })
    .from(schema.scanEvents)
    .all();

  const assignedTags = new Map(
    db
      .select({ uid: schema.tags.uid, pet_id: schema.tags.pet_id })
      .from(schema.tags)
      .where(isNotNull(schema.tags.pet_id))
      .all()
      .map((t) => [t.uid, t.pet_id]),
  );

  let assocTotal = 0;
  let assocCorrect = 0;
  for (const s of allScans) {
    const expectedPet = assignedTags.get(s.uid);
    if (expectedPet !== undefined && s.matched_pet_id !== null) {
      assocTotal += 1;
      if (s.matched_pet_id === expectedPet) assocCorrect += 1;
    }
  }

  const trialErrors = trials.map((t) => ({
    ...t,
    abs_error_kg: Number(absError(t.reference_kg, t.measured_kg).toFixed(3)),
  }));

  return {
    tests,
    trials: trialErrors,
    metrics: {
      mae_kg: meanAbsoluteError(trials),
      trial_count: trials.length,
      spread_kg: spread(trials.map((t) => t.measured_kg)),
      tag_read_pct: publicMetrics.tag_read_pct,
      scan_count: publicMetrics.scans,
      association_pct: associationAccuracy(assocCorrect, assocTotal),
      assoc_count: assocTotal,
    },
  };
}
