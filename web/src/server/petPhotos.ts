import fs from "node:fs";
import path from "node:path";

/**
 * Pet profile photos live on disk (data/pet-photos/<petId>.<ext>, or PET_PHOTO_DIR), not in the
 * database. The pets.photo_updated_at column records that one exists.
 */

export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;

export type PhotoType = { ext: "jpg" | "png" | "webp"; mime: string };

const TYPES: PhotoType[] = [
  { ext: "jpg", mime: "image/jpeg" },
  { ext: "png", mime: "image/png" },
  { ext: "webp", mime: "image/webp" },
];

export function photoDir(): string {
  return process.env.PET_PHOTO_DIR || path.join("data", "pet-photos");
}

/** Identify JPEG / PNG / WebP from magic bytes; the client-declared type is ignored. */
export function sniffPhoto(b: Uint8Array): PhotoType | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return TYPES[0];
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return TYPES[1];
  if (
    b.length >= 12 &&
    String.fromCharCode(b[0], b[1], b[2], b[3]) === "RIFF" &&
    String.fromCharCode(b[8], b[9], b[10], b[11]) === "WEBP"
  ) return TYPES[2];
  return null;
}

const fileFor = (petId: number, t: PhotoType) => path.join(photoDir(), `${petId}.${t.ext}`);

export function removePhoto(petId: number): void {
  for (const t of TYPES) fs.rmSync(fileFor(petId, t), { force: true });
}

/** Write atomically (tmp + rename) and drop any other-format copy for this pet. */
export function savePhoto(petId: number, bytes: Uint8Array, type: PhotoType): void {
  fs.mkdirSync(photoDir(), { recursive: true });
  const target = fileFor(petId, type);
  const tmp = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, bytes);
  for (const t of TYPES) if (t.ext !== type.ext) fs.rmSync(fileFor(petId, t), { force: true });
  fs.renameSync(tmp, target);
}

export function readPhoto(petId: number): { bytes: Buffer; type: PhotoType } | null {
  for (const t of TYPES) {
    try {
      return { bytes: fs.readFileSync(fileFor(petId, t)), type: t };
    } catch {
      /* try next format */
    }
  }
  return null;
}
