/** Validation maths from PDF §6. Pure functions; null means "no data yet". */
export type Trial = { reference_kg: number; measured_kg: number };

export const absError = (reference: number, measured: number) => Math.abs(measured - reference);

export function meanAbsoluteError(trials: Trial[]): number | null {
  if (!trials.length) return null;
  return trials.reduce((s, t) => s + absError(t.reference_kg, t.measured_kg), 0) / trials.length;
}

/** Max minus min. */
export function spread(values: number[]): number | null {
  if (!values.length) return null;
  return Math.max(...values) - Math.min(...values);
}

/** Successful reads / attempts × 100. */
export function tagReadRate(scans: { matched: boolean }[], attempts: number): number | null {
  if (attempts <= 0) return null;
  return (scans.filter((s) => s.matched).length / attempts) * 100;
}

export function associationAccuracy(correct: number, total: number): number | null {
  if (total <= 0) return null;
  return (correct / total) * 100;
}
