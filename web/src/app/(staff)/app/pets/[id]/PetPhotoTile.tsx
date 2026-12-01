"use client";

import { useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import { announcePetPhoto, cn, PetAvatar, preparePetPhoto, usePetPhoto } from "@/components/app";

type Props = {
  petId: number;
  name: string;
  species: "cat" | "dog";
  photoUpdatedAt: string | null;
  onChange: (photoUpdatedAt: string | null) => void;
};

const roundBase = "grid size-9 place-items-center rounded-full transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50";
const roundBtn = `${roundBase} border border-line bg-panel text-ink hover:bg-surface`;
const roundBtnPrimary = `${roundBase} bg-ink text-bg hover:bg-ink/85`;

/** Profile photo with upload/replace and remove. Images are downscaled in the browser before upload. */
export function PetPhotoTile({ petId, name, species, photoUpdatedAt, onChange }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const has = usePetPhoto(petId, photoUpdatedAt) !== null;
  const changed = (v: string | null) => {
    announcePetPhoto(petId, v);
    onChange(v);
  };

  async function upload(file: File) {
    setErr(null);
    let blob: Blob;
    try {
      blob = await preparePetPhoto(file);
    } catch {
      setErr("Couldn't read that image. Try a JPEG or PNG.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/pets/${petId}/photo`, { method: "PUT", headers: { "content-type": blob.type }, body: blob });
      const body = (await res.json().catch(() => ({}))) as { photo_updated_at?: string; error?: string };
      if (!res.ok || !body.photo_updated_at) setErr(body.error ?? "Upload failed. Please try again.");
      else changed(body.photo_updated_at);
    } catch {
      setErr("Unable to reach the server.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setErr(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/pets/${petId}/photo`, { method: "DELETE" });
      if (res.ok) changed(null);
      else setErr("Could not remove the photo.");
    } catch {
      setErr("Unable to reach the server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="shrink-0">
      <div className={cn("relative w-fit", busy && "opacity-60")}>
        <PetAvatar
          petId={petId}
          name={name}
          species={species}
          photoUpdatedAt={photoUpdatedAt}
          className="size-28 rounded-[26px] md:size-32"
        />
        <div className="absolute -bottom-2 -right-2 flex gap-1.5">
          {has ? (
            <button type="button" onClick={remove} disabled={busy} aria-label={`Remove photo of ${name}`} title="Remove photo" className={roundBtn}>
              <Trash2 aria-hidden="true" size={15} strokeWidth={1.6} />
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={busy}
            aria-label={has ? `Change photo of ${name}` : `Add a photo of ${name}`}
            title={has ? "Change photo" : "Add photo"}
            className={roundBtnPrimary}
          >
            <Camera aria-hidden="true" size={15} strokeWidth={1.6} />
          </button>
        </div>
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void upload(f);
          }}
        />
      </div>
      {err ? <p role="alert" className="mt-3 max-w-48 text-xs text-bad">{err}</p> : null}
    </div>
  );
}
