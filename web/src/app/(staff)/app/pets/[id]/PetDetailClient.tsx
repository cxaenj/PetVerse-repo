"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ChartLine,
  Check,
  ClipboardList,
  Clock,
  Pencil,
  Scale,
  StickyNote,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  Button,
  cn,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Select,
  SpeciesIcon,
  StatusBadge,
  Textarea,
} from "@/components/app";
import { PetWeightChart } from "./PetWeightChart";

type PetData = {
  id: number;
  name: string;
  species: "cat" | "dog";
  breed: string | null;
  sex: "male" | "female" | "unknown";
  birthdate: string | null;
  owner_name: string;
  owner_phone: string | null;
  notes: string | null;
  created_at: string;
  tags: { uid: string; pet_id: number | null; first_seen_at: string; registered_at: string | null }[];
  visits: { id: number; pet_id: number; reason: string | null; status: "open" | "closed"; opened_at: string; closed_at: string | null }[];
  measurements: {
    measurement_id: string;
    pet_id: number;
    visit_id: number;
    device_id: string;
    weight_kg: number;
    tare_mode: "empty" | "carrier";
    captured_at: string;
    time_source: string;
    save_status: string;
  }[];
};

function sanitizeErrorMessage(err: string | undefined | null, fallback: string): string {
  if (!err) return fallback;
  if (
    err.includes("Invalid input:") ||
    err.includes("expected string") ||
    err.includes("received null") ||
    err.includes("SyntaxError") ||
    err.includes("Internal error")
  ) {
    return "Please check the entered information and try again.";
  }
  return err;
}

function SectionHead({
  id,
  icon: Icon,
  title,
  count,
  unit,
  aside,
  dark = false,
}: {
  id: string;
  icon: LucideIcon;
  title: string;
  count: number;
  unit: string;
  aside?: React.ReactNode;
  dark?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex items-center gap-3">
        <span className={cn("grid size-10 place-items-center rounded-full border", dark ? "border-deep-ink/40" : "border-line text-ink")}>
          <Icon aria-hidden="true" size={17} strokeWidth={1.5} />
        </span>
        <div>
          <h2 id={id} className={cn("text-[15px] font-medium", dark ? "text-deep-ink" : "text-ink")}>
            {title}
          </h2>
          <p className={cn("flex items-baseline gap-1", dark ? "text-deep-muted" : "text-muted")}>
            <span data-num className={cn("text-[28px] font-light leading-none tracking-[-0.03em]", dark ? "text-deep-ink" : "text-ink")}>
              {count}
            </span>
            <span className="text-xs">{unit}</span>
          </p>
        </div>
      </div>
      {aside}
    </div>
  );
}

export function PetDetailClient({ pet: initialPet }: { pet: PetData }) {
  const router = useRouter();
  const [pet, setPet] = useState<PetData>(initialPet);
  const [isEditing, setIsEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Form draft state
  const [name, setName] = useState(initialPet.name);
  const [species, setSpecies] = useState<"cat" | "dog">(initialPet.species);
  const [breed, setBreed] = useState(initialPet.breed ?? "");
  const [sex, setSex] = useState<"male" | "female" | "unknown">(initialPet.sex ?? "unknown");
  const [birthdate, setBirthdate] = useState(initialPet.birthdate ?? "");
  const [ownerName, setOwnerName] = useState(initialPet.owner_name ?? "");
  const [ownerPhone, setOwnerPhone] = useState(initialPet.owner_phone ?? "");
  const [notes, setNotes] = useState(initialPet.notes ?? "");

  const startEditing = () => {
    setName(pet.name);
    setSpecies(pet.species);
    setBreed(pet.breed ?? "");
    setSex(pet.sex ?? "unknown");
    setBirthdate(pet.birthdate ?? "");
    setOwnerName(pet.owner_name ?? "");
    setOwnerPhone(pet.owner_phone ?? "");
    setNotes(pet.notes ?? "");
    setErr(null);
    setIsEditing(true);
  };

  const cancelEditing = () => {
    setIsEditing(false);
    setErr(null);
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErr("Please enter the pet's name.");
      return;
    }
    if (!ownerName.trim()) {
      setErr("Please enter the owner's name.");
      return;
    }

    setBusy(true);
    setErr(null);

    try {
      const res = await fetch(`/api/pets/${pet.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          species,
          breed: breed.trim() || null,
          sex,
          birthdate: birthdate.trim() || null,
          owner_name: ownerName.trim(),
          owner_phone: ownerPhone.trim() || null,
          notes: notes.trim() || null,
        }),
      });

      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setErr(sanitizeErrorMessage(body.error, "Could not update pet data. Please verify the entered details."));
      } else {
        const updated = await res.json();
        setPet((prev) => ({
          ...prev,
          ...updated,
        }));
        setIsEditing(false);
        router.refresh();
      }
    } catch {
      setErr("Unable to reach the server. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const chartPoints = [...pet.measurements]
    .reverse()
    .map((m) => ({
      id: m.measurement_id,
      date: m.captured_at.slice(0, 10),
      weight_kg: m.weight_kg,
    }));

  const maxWeight = Math.max(0.001, ...pet.measurements.map((m) => m.weight_kg));
  const weightsPerVisit = new Map<number, number>();
  for (const m of pet.measurements) weightsPerVisit.set(m.visit_id, (weightsPerVisit.get(m.visit_id) ?? 0) + 1);
  const latest = pet.measurements[0] ?? null;
  const p2 = (n: number) => String(n).padStart(2, "0");
  const hhmm = (iso: string) => {
    const d = new Date(iso);
    return `${p2(d.getHours())}:${p2(d.getMinutes())}`;
  };
  const mmdd = (iso: string) => {
    const d = new Date(iso);
    return `${p2(d.getMonth() + 1)}/${p2(d.getDate())}`;
  };

  const metaParts = [
    pet.species,
    pet.breed,
    pet.sex !== "unknown" ? pet.sex : null,
    pet.owner_name ? `Owner: ${pet.owner_name}` : null,
    pet.owner_phone ? `Tel: ${pet.owner_phone}` : null,
    pet.birthdate ? `Born: ${pet.birthdate}` : null,
  ].filter(Boolean);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/app/pets"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to pets
        </Link>
      </div>

      <PageHeader
        title={
          <span className="inline-flex items-center gap-2.5">
            <SpeciesIcon species={pet.species} className="h-5 w-5 text-accent" />
            <span>{pet.name}</span>
          </span>
        }
        description={metaParts.join(" · ")}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {pet.tags.length > 0 ? (
              pet.tags.map((t) => (
                <span
                  key={t.uid}
                  data-num
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-panel px-3 font-mono text-xs text-ink"
                >
                  {t.uid}
                </span>
              ))
            ) : (
              <StatusBadge tone="idle">No tag assigned</StatusBadge>
            )}
            <Button
              variant={isEditing ? "ghost" : "secondary"}
              size="sm"
              onClick={isEditing ? cancelEditing : startEditing}
              className="h-8 rounded-full! px-4"
            >
              {isEditing ? (
                <>
                  <X className="h-3.5 w-3.5" />
                  Cancel
                </>
              ) : (
                <>
                  <Pencil className="h-3.5 w-3.5" />
                  Edit pet
                </>
              )}
            </Button>
          </div>
        }
      />

      {isEditing ? (
        <section aria-labelledby="edit-title" className="rounded-[26px] border border-line bg-panel p-5">
          <div className="mb-4 flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-full border border-line text-ink">
              <Pencil aria-hidden="true" size={16} strokeWidth={1.5} />
            </span>
            <h2 id="edit-title" className="text-[15px] font-medium text-ink">Edit details for {pet.name}</h2>
          </div>
          <form onSubmit={handleUpdate} className="space-y-4 [&_input]:rounded-full! [&_input]:px-4 [&_select]:rounded-full! [&_select]:pl-4 [&_textarea]:rounded-[18px]! [&_textarea]:px-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Pet Name" id="edit-name">
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  placeholder="e.g. Mingming"
                />
              </Field>

              <Field label="Species" id="edit-species">
                <Select
                  value={species}
                  onChange={(e) => setSpecies(e.target.value as "cat" | "dog")}
                >
                  <option value="cat">Cat</option>
                  <option value="dog">Dog</option>
                </Select>
              </Field>

              <Field label="Breed" id="edit-breed">
                <Input
                  value={breed}
                  onChange={(e) => setBreed(e.target.value)}
                  placeholder="e.g. Puspin, Golden Retriever"
                />
              </Field>

              <Field label="Sex" id="edit-sex">
                <Select
                  value={sex}
                  onChange={(e) => setSex(e.target.value as "male" | "female" | "unknown")}
                >
                  <option value="unknown">Unknown</option>
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                </Select>
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Owner Name" id="edit-owner-name">
                <Input
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  required
                  placeholder="Owner's full name"
                />
              </Field>

              <Field label="Owner Phone" id="edit-owner-phone">
                <Input
                  type="tel"
                  value={ownerPhone}
                  onChange={(e) => setOwnerPhone(e.target.value)}
                  placeholder="e.g. 0917-123-4567"
                />
              </Field>

              <Field label="Birthdate" id="edit-birthdate">
                <Input
                  type="date"
                  value={birthdate}
                  onChange={(e) => setBirthdate(e.target.value)}
                />
              </Field>
            </div>

            <Field label="Notes & Allergies" id="edit-notes">
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Medical history, special diet, temperament, or allergies..."
                rows={3}
              />
            </Field>

            {err ? <p className="text-xs text-bad">{err}</p> : null}

            <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
              <Button type="button" variant="ghost" onClick={cancelEditing} disabled={busy} className="rounded-full! px-5">
                Cancel
              </Button>
              <Button type="submit" disabled={busy} className="rounded-full! px-5">
                <Check className="h-4 w-4" />
                {busy ? "Saving changes..." : "Save changes"}
              </Button>
            </div>
          </form>
        </section>
      ) : null}

      {!isEditing && pet.notes ? (
        <section aria-label="Notes" className="flex gap-3 rounded-[26px] border border-line bg-panel p-5">
          <span className="grid size-10 shrink-0 place-items-center rounded-full border border-line text-ink">
            <StickyNote aria-hidden="true" size={16} strokeWidth={1.5} />
          </span>
          <div>
            <h2 className="text-[15px] font-medium text-ink">Notes</h2>
            <p className="mt-1 whitespace-pre-wrap text-sm text-muted">{pet.notes}</p>
          </div>
        </section>
      ) : null}

      <section aria-labelledby="history-title" className="space-y-3 rounded-[26px] border border-line bg-panel p-5">
        <SectionHead
          id="history-title"
          icon={ChartLine}
          title="Weight history"
          count={pet.measurements.length}
          unit={pet.measurements.length === 1 ? "measurement" : "measurements"}
        />
        <PetWeightChart points={chartPoints} />
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section aria-labelledby="ledger-title" className="rounded-[26px] border border-line bg-panel p-5">
          <SectionHead
            id="ledger-title"
            icon={Scale}
            title="Weight ledger"
            count={pet.measurements.length}
            unit={pet.measurements.length === 1 ? "reading" : "readings"}
            aside={
              latest ? (
                <span className="text-right text-xs text-muted">
                  Latest
                  <span data-num className="block font-mono text-[15px] text-ink">
                    {latest.weight_kg.toFixed(3)} kg
                  </span>
                </span>
              ) : null
            }
          />
          {pet.measurements.length === 0 ? (
            <div className="mt-4 rounded-[20px] border border-dashed border-line p-6">
              <EmptyState icon={Scale} title="No measurements yet." />
            </div>
          ) : (
            <ol className="mt-4 flex flex-col gap-2">
              {pet.measurements.map((m) => {
                const pct = (m.weight_kg / maxWeight) * 100;
                const saved = m.save_status === "saved";
                return (
                  <li
                    key={m.measurement_id}
                    title={m.measurement_id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-[20px] border border-line px-4 py-3 transition-colors duration-150 hover:bg-surface sm:grid-cols-[92px_minmax(0,1fr)_auto_auto]"
                  >
                    <span data-num className="text-xs text-muted">
                      <span className="block text-ink">{mmdd(m.captured_at)}</span>
                      {hhmm(m.captured_at)}
                    </span>
                    <span data-num className="justify-self-end font-mono text-[15px] font-medium text-ink sm:order-3">
                      {m.weight_kg.toFixed(3)}
                      <span className="ml-0.5 text-[11px] font-normal text-muted">kg</span>
                    </span>
                    <span aria-hidden="true" className="col-span-2 h-2.5 overflow-hidden rounded-full bg-ink/8 sm:order-2 sm:col-span-1">
                      <span className="block h-full rounded-full bg-ink" style={{ width: `${Math.max(4, pct)}%` }} />
                    </span>
                    <span className="col-span-2 flex items-center gap-1.5 sm:order-4 sm:col-span-1">
                      <span
                        className={cn(
                          "rounded-full border px-2.5 py-0.5 text-[11px]",
                          m.tare_mode === "carrier" ? "border-warn/40 text-warn" : "border-line text-muted",
                        )}
                      >
                        {m.tare_mode === "carrier" ? "Carrier" : "Empty"}
                      </span>
                      <span
                        title={`Save status: ${m.save_status}`}
                        className={cn(
                          "grid size-6 place-items-center rounded-full",
                          saved ? "bg-ok text-panel" : "border border-warn text-warn",
                        )}
                      >
                        {saved ? <Check aria-hidden="true" size={13} strokeWidth={2.5} /> : <Clock aria-hidden="true" size={12} />}
                        <span className="sr-only">{m.save_status}</span>
                      </span>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <section aria-labelledby="timeline-title" className="rounded-[26px] bg-deep p-5 text-deep-ink">
          <SectionHead
            id="timeline-title"
            icon={ClipboardList}
            title="Visit timeline"
            count={pet.visits.length}
            unit={pet.visits.length === 1 ? "visit" : "visits"}
            dark
          />
          {pet.visits.length === 0 ? (
            <p className="mt-4 rounded-[20px] border border-dashed border-deep-line p-6 text-center text-sm text-deep-muted">
              No visits yet. Scan this pet&apos;s tag at the station to open one.
            </p>
          ) : (
            <ol className="relative mt-5 ml-2 border-l border-deep-line">
              {pet.visits.map((v) => {
                const open = v.status === "open";
                const d = new Date(v.opened_at);
                const n = weightsPerVisit.get(v.id) ?? 0;
                return (
                  <li key={v.id} className="relative pb-5 pl-6 last:pb-0">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "absolute -left-[7px] top-1.5 size-3.5 rounded-full border-2",
                        open ? "border-accent bg-accent" : "border-deep-muted bg-deep",
                      )}
                    />
                    <div className="rounded-[20px] border border-deep-line bg-deep-raise px-4 py-3 transition-colors duration-150 hover:border-deep-ink/30">
                      <div className="flex items-start justify-between gap-3">
                        <p data-num className="leading-none">
                          <span className="text-[28px] font-light tracking-[-0.03em]">{d.getDate()}</span>
                          <span className="ml-1.5 text-xs text-deep-muted">
                            {d.toLocaleString("en", { month: "short" })} {d.getFullYear()} · {hhmm(v.opened_at)}
                          </span>
                        </p>
                        <span
                          className={cn(
                            "rounded-full px-2.5 py-0.5 text-[11px] font-medium",
                            open ? "bg-accent text-accent-ink" : "border border-deep-line text-deep-muted",
                          )}
                        >
                          {open ? "Open" : "Closed"}
                        </span>
                      </div>
                      <p className="mt-2 text-sm">{v.reason || "Intake check"}</p>
                      <p data-num className="mt-0.5 text-xs text-deep-muted">
                        Visit #{v.id} · {n} {n === 1 ? "weight" : "weights"}
                        {v.closed_at ? ` · closed ${hhmm(v.closed_at)}` : ""}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
