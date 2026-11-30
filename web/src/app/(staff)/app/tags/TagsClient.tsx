"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Nfc, Plus } from "lucide-react";
import { cn, PageHeader, Pagination, SpeciesIcon, usePagination } from "@/components/app";

type TagItem = {
  uid: string;
  pet_id: number | null;
  first_seen_at: string;
  registered_at: string | null;
  pet_name: string | null;
  species: "cat" | "dog" | null;
};

type PetOption = {
  id: number;
  name: string;
  species: "cat" | "dog";
  assignedTagCount?: number;
};

/** "04A21F9C" -> "04 A2 1F 9C"; leaves already-spaced or odd UIDs readable. */
function groupUid(uid: string) {
  const hex = uid.replace(/[^0-9a-f]/gi, "").toUpperCase();
  if (hex.length < 4 || hex.length % 2) return uid.toUpperCase();
  return hex.match(/.{2}/g)!.join(" ");
}

function seen(iso: string) {
  return iso.slice(0, 16).replace("T", " ");
}

/** Round NFC badge with a punched key-ring hole at its top-left. */
function KeyHole({ dark }: { dark: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative grid size-11 shrink-0 place-items-center rounded-full border",
        dark ? "border-deep-ink/40 text-deep-ink" : "border-line text-ink",
      )}
    >
      <Nfc size={17} strokeWidth={1.5} />
      <span
        className={cn(
          "absolute -left-0.5 -top-0.5 size-3 rounded-full border-2",
          dark ? "border-deep-ink/70 bg-deep" : "border-ink/60 bg-panel",
        )}
      />
    </span>
  );
}

function LaneHeader({ title, sub, count, dark }: { title: string; sub: string; count: number; dark: boolean }) {
  return (
    <div className={cn("flex items-end justify-between gap-4 border-b pb-5", dark ? "border-deep-line" : "border-line")}>
      <div>
        <h2 className="text-[24px] font-normal leading-none tracking-[-0.03em]">{title}</h2>
        <p className={cn("mt-2 text-xs", dark ? "text-deep-muted" : "text-muted")}>{sub}</p>
      </div>
      <p data-num className="text-[56px] font-light leading-[0.8] tracking-[-0.04em]">
        {count}
      </p>
    </div>
  );
}

export function TagsClient({ tags, pets }: { tags: TagItem[]; pets: PetOption[] }) {
  const router = useRouter();
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [draftPet, setDraftPet] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);

  // Pet IDs that already have a tag
  const assignedPetIds = useMemo(() => {
    const ids = new Set<number>();
    for (const t of tags) if (t.pet_id !== null) ids.add(t.pet_id);
    return ids;
  }, [tags]);

  // Only pets without a tag can take a new one
  const availablePets = useMemo(
    () => pets.filter((p) => !assignedPetIds.has(p.id) && (p.assignedTagCount === undefined || p.assignedTagCount === 0)),
    [pets, assignedPetIds],
  );

  const waiting = tags.filter((t) => t.pet_id === null);
  const assigned = tags.filter((t) => t.pet_id !== null);
  const assignedPager = usePagination(assigned, 8);

  const assign = async (uid: string, petId: number | null) => {
    setBusyUid(uid);
    setErr(null);
    try {
      const res = await fetch("/api/tags/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid, pet_id: petId }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setErr(body.error ?? "Failed to update tag.");
      } else {
        router.refresh();
      }
    } catch {
      setErr("Network error while updating tag.");
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="NFC tags"
        description="Assign unknown scanned tags to clinic pets or release old tags."
        actions={
          <Link
            href="/app/pets?new=true"
            className="glass glass-press inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-medium text-ink hover:text-accent"
          >
            <Plus aria-hidden="true" size={16} strokeWidth={1.8} className="text-accent" />
            Register new pet
          </Link>
        }
      />

      {err ? (
        <p role="alert" className="rounded-full border border-bad/30 px-4 py-2 text-sm text-bad">
          {err}
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        {/* Lane 1: tags that need a pet */}
        <section aria-labelledby="lane-waiting" className="rounded-[28px] bg-deep p-5 text-deep-ink md:p-6">
          <div id="lane-waiting">
            <LaneHeader
              title="Waiting for a pet"
              sub="Scanned at the station but not linked yet"
              count={waiting.length}
              dark
            />
          </div>

          {waiting.length === 0 ? (
            <p className="mt-5 rounded-[26px] border border-dashed border-deep-line px-5 py-8 text-center text-sm text-deep-muted">
              Every scanned tag has a pet. A new tag shows up here after its first scan.
            </p>
          ) : (
            <ul className="mt-5 flex flex-col gap-2.5">
              {waiting.map((r) => {
                const busy = busyUid === r.uid;
                const value = draftPet[r.uid] ?? (availablePets[0] ? String(availablePets[0].id) : "");
                return (
                  <li
                    key={r.uid}
                    className="flex flex-col gap-3 rounded-[26px] border border-deep-line bg-deep-raise p-2 pr-3 transition-colors duration-150 hover:border-deep-ink/30 sm:flex-row sm:items-center sm:rounded-full"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <KeyHole dark />
                      <div className="min-w-0">
                        <p data-num className="truncate font-mono text-[17px] tracking-[0.12em]">
                          {groupUid(r.uid)}
                        </p>
                        <p className="text-[11px] text-deep-muted">First seen {seen(r.first_seen_at)}</p>
                      </div>
                    </div>

                    {availablePets.length === 0 ? (
                      <Link
                        href="/app/pets?new=true"
                        className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-deep-ink px-4 text-xs font-medium text-deep hover:bg-deep-ink/90"
                      >
                        <Plus aria-hidden="true" size={14} strokeWidth={2} />
                        Register new pet
                      </Link>
                    ) : (
                      <div className="flex items-center gap-2">
                        <select
                          aria-label={`Select pet for tag ${r.uid}`}
                          value={value}
                          disabled={busy}
                          onChange={(e) => {
                            if (e.target.value === "__new__") {
                              router.push("/app/pets?new=true");
                              return;
                            }
                            setDraftPet((prev) => ({ ...prev, [r.uid]: e.target.value }));
                          }}
                          className="h-9 min-w-0 flex-1 rounded-full border border-deep-line bg-deep px-3 text-xs text-deep-ink sm:w-40 sm:flex-none"
                        >
                          {availablePets.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({p.species})
                            </option>
                          ))}
                          <option value="__new__">+ Register new pet...</option>
                        </select>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            if (value && value !== "__new__") assign(r.uid, Number(value));
                          }}
                          className="glass-press h-9 shrink-0 rounded-full bg-accent px-4 text-xs font-medium text-accent-ink hover:bg-accent/90 disabled:opacity-50"
                        >
                          {busy ? "Saving..." : "Assign"}
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Lane 2: tags on a pet's collar */}
        <section aria-labelledby="lane-assigned" className="rounded-[28px] border border-line bg-panel p-5 text-ink md:p-6">
          <div id="lane-assigned">
            <LaneHeader title="Assigned" sub="On a pet's collar and ready to scan" count={assigned.length} dark={false} />
          </div>

          {assigned.length === 0 ? (
            <p className="mt-5 rounded-[26px] border border-dashed border-line px-5 py-8 text-center text-sm text-muted">
              No tags linked to a pet yet.
            </p>
          ) : (
            <ul className="mt-5 flex flex-col gap-2.5">
              {assignedPager.pageItems.map((r) => {
                const busy = busyUid === r.uid;
                return (
                  <li
                    key={r.uid}
                    className="flex items-center gap-3 rounded-full border border-line bg-bg p-2 pr-2.5 transition-colors duration-150 hover:border-ink/25"
                  >
                    <KeyHole dark={false} />
                    <div className="min-w-0 flex-1">
                      <p data-num className="truncate font-mono text-[15px] tracking-[0.12em] sm:text-[17px]">
                        {groupUid(r.uid)}
                      </p>
                      {r.pet_name && r.species ? (
                        <Link
                          href={`/app/pets/${r.pet_id}`}
                          className="group inline-flex max-w-full items-center gap-1.5 text-xs font-medium text-ink hover:text-accent"
                        >
                          <SpeciesIcon species={r.species} className="h-3.5 w-3.5 shrink-0 text-accent" />
                          <span className="truncate">{r.pet_name}</span>
                          <ArrowUpRight aria-hidden="true" size={12} className="shrink-0 opacity-60 group-hover:opacity-100" />
                        </Link>
                      ) : (
                        <p className="text-[11px] text-muted">First seen {seen(r.first_seen_at)}</p>
                      )}
                    </div>
                    <span data-num className="hidden text-[11px] text-muted md:block">
                      {seen(r.first_seen_at)}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => assign(r.uid, null)}
                      className="glass-press h-9 shrink-0 rounded-full border border-line px-4 text-xs font-medium text-ink hover:border-bad/40 hover:text-bad disabled:opacity-50"
                    >
                      {busy ? "Updating..." : "Unassign"}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <Pagination page={assignedPager.page} pageCount={assignedPager.pageCount} onChange={assignedPager.setPage} label="assigned tags" className="mt-4" />
        </section>
      </div>
    </div>
  );
}
