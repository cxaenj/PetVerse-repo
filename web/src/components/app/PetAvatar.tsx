"use client";

import { useState, useSyncExternalStore } from "react";
import { CAT_PATH, DOG_PATH } from "./BrandMark";
import { cn } from "./cn";

export type PetAvatarProps = {
  petId: number;
  name: string;
  species: "cat" | "dog";
  /** pets.photo_updated_at from the server; null shows the species silhouette. Also busts the cache. */
  photoUpdatedAt: string | null;
  /** Size and radius classes, e.g. "size-14 rounded-[18px]". */
  className?: string;
};

export const petPhotoUrl = (petId: number, v: string) => `/api/pets/${petId}/photo?v=${encodeURIComponent(v)}`;

/* ---------- live photo store ----------
 * After an upload or removal, every mounted avatar for that pet switches at once, including on
 * pages restored from the router cache (back button) and in other tabs (BroadcastChannel).
 * Other devices get the change through the staff SSE stream ("photo" event -> announcePetPhoto).
 */
const overrides = new Map<number, string | null>();
const listeners = new Set<() => void>();
let channel: BroadcastChannel | null = null;

function apply(petId: number, v: string | null) {
  if (overrides.has(petId) && overrides.get(petId) === v) return;
  overrides.set(petId, v);
  for (const fn of listeners) fn();
}

function ensureChannel() {
  if (channel || typeof BroadcastChannel === "undefined") return;
  channel = new BroadcastChannel("pv-pet-photo");
  channel.onmessage = (e: MessageEvent<{ petId: number; v: string | null }>) => apply(e.data.petId, e.data.v);
}

/** Tell every avatar (this tab and other tabs) that a pet's photo changed. */
export function announcePetPhoto(petId: number, photoUpdatedAt: string | null) {
  apply(petId, photoUpdatedAt);
  ensureChannel();
  channel?.postMessage({ petId, v: photoUpdatedAt });
}

function subscribe(fn: () => void) {
  ensureChannel();
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Current photo version for a pet: the latest announced change, else the server value. */
export function usePetPhoto(petId: number, serverValue: string | null): string | null {
  return useSyncExternalStore(
    subscribe,
    () => (overrides.has(petId) ? overrides.get(petId)! : serverValue),
    () => serverValue,
  );
}

/* ---------- avatar ---------- */

/** Pet photo, or the PetVerse species silhouette on a soft tile when there is none (or it fails to load). */
export function PetAvatar({ petId, name, species, photoUpdatedAt, className }: PetAvatarProps) {
  const v = usePetPhoto(petId, photoUpdatedAt);
  const [failed, setFailed] = useState<string | null>(null);
  const box = className ?? "size-14 rounded-[18px]";

  if (v !== null && failed !== v) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- auth-cookie API route; next/image would proxy without it
      <img
        src={petPhotoUrl(petId, v)}
        alt={`Photo of ${name}`}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(v)}
        className={cn("shrink-0 bg-surface object-cover", box)}
      />
    );
  }
  return <SpeciesSilhouette species={species} label={`${name}, ${species}, no photo`} className={box} />;
}

/** Cat or dog silhouette from the PetVerse mark on a soft tile; the stand-in for a missing photo. */
export function SpeciesSilhouette({ species, className, label }: { species: "cat" | "dog"; className?: string; label?: string }) {
  const cat = species === "cat";
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn("grid shrink-0 place-items-center overflow-hidden bg-surface", className)}
    >
      <svg viewBox={cat ? "40 30 280 300" : "226 56 250 274"} className="h-[78%] w-[78%]" aria-hidden="true">
        <path d={cat ? CAT_PATH : DOG_PATH} className={cat ? "fill-ink" : "fill-muted"} />
      </svg>
    </span>
  );
}

/**
 * Downscale a picked image to at most `max` px on its longest side and re-encode as JPEG.
 * Keeps uploads small, applies EXIF rotation and strips metadata (e.g. GPS) from phone photos.
 */
export async function preparePetPhoto(file: File, max = 1024): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unavailable");
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.86));
  if (!blob) throw new Error("encode failed");
  return blob;
}
