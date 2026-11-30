/** Normalise a tag UID to uppercase hex, no separators, 8–20 chars; null if invalid. */
export function normalizeUid(raw: string): string | null {
  const s = raw.replace(/[\s:\-]/g, "").toUpperCase();
  return /^[0-9A-F]{8,20}$/.test(s) ? s : null;
}
