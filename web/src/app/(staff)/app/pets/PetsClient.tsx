"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowUpRight, Check, Nfc, Pencil, Plus, Search, X } from "lucide-react";
import { Pagination, usePagination, useLiveRefresh,
  Button,
  Card,
  cn,
  EmptyState,
  Field,
  Input,
  PageHeader,
  PetAvatar,
  Select,
  SpeciesIcon,
  Textarea,
} from "@/components/app";

type PetItem = {
  id: number;
  name: string;
  species: "cat" | "dog";
  breed: string | null;
  sex: "male" | "female" | "unknown";
  birthdate: string | null;
  owner_name: string | null;
  owner_phone: string | null;
  notes: string | null;
  photo_updated_at: string | null;
  tag_uids: string[];
  last_weight_kg: number | null;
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

export function PetsClient({ initialPets }: { initialPets: PetItem[] }) {
  const router = useRouter();
  useLiveRefresh(["pets"]);
  const searchParams = useSearchParams();
  const [pets, setPets] = useState<PetItem[]>(initialPets);
  // A router refresh hands down fresh server rows; take them instead of keeping stale local state.
  useEffect(() => setPets(initialPets), [initialPets]);
  const [query, setQuery] = useState("");
  const [species, setSpecies] = useState<"all" | "cat" | "dog">("all");
  const [showAdd, setShowAdd] = useState(false);

  useEffect(() => {
    if (searchParams.get("new") === "true") {
      setShowAdd(true);
    }
  }, [searchParams]);
  const [editingPet, setEditingPet] = useState<PetItem | null>(null);

  // Add form fields
  const [addName, setAddName] = useState("");
  const [addSpecies, setAddSpecies] = useState<"cat" | "dog">("cat");
  const [addBreed, setAddBreed] = useState("");
  const [addSex, setAddSex] = useState<"male" | "female" | "unknown">("unknown");
  const [addBirthdate, setAddBirthdate] = useState("");
  const [addOwnerName, setAddOwnerName] = useState("");
  const [addOwnerPhone, setAddOwnerPhone] = useState("");
  const [addNotes, setAddNotes] = useState("");

  // Edit form fields
  const [editName, setEditName] = useState("");
  const [editSpecies, setEditSpecies] = useState<"cat" | "dog">("cat");
  const [editBreed, setEditBreed] = useState("");
  const [editSex, setEditSex] = useState<"male" | "female" | "unknown">("unknown");
  const [editBirthdate, setEditBirthdate] = useState("");
  const [editOwnerName, setEditOwnerName] = useState("");
  const [editOwnerPhone, setEditOwnerPhone] = useState("");
  const [editNotes, setEditNotes] = useState("");

  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const startEditing = (p: PetItem) => {
    setShowAdd(false);
    setEditingPet(p);
    setEditName(p.name);
    setEditSpecies(p.species);
    setEditBreed(p.breed ?? "");
    setEditSex(p.sex ?? "unknown");
    setEditBirthdate(p.birthdate ?? "");
    setEditOwnerName(p.owner_name ?? "");
    setEditOwnerPhone(p.owner_phone ?? "");
    setEditNotes(p.notes ?? "");
    setErr(null);
  };

  const cancelEditing = () => {
    setEditingPet(null);
    setErr(null);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return pets;
    return pets.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.owner_name ?? "").toLowerCase().includes(q) ||
        (p.breed ?? "").toLowerCase().includes(q) ||
        p.tag_uids.some((u) => u.toLowerCase().includes(q)),
    );
  }, [pets, query]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addName.trim()) {
      setErr("Please enter the pet's name.");
      return;
    }
    if (!addOwnerName.trim()) {
      setErr("Please enter the owner's name.");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/pets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: addName.trim(),
          species: addSpecies,
          breed: addBreed.trim() || null,
          sex: addSex,
          birthdate: addBirthdate.trim() || null,
          owner_name: addOwnerName.trim(),
          owner_phone: addOwnerPhone.trim() || null,
          notes: addNotes.trim() || null,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setErr(sanitizeErrorMessage(body.error, "Could not create pet. Please verify the entered details."));
      } else {
        const created = await res.json();
        setPets((prev) => [
          ...prev,
          {
            ...created,
            tag_uids: [],
            last_weight_kg: null,
          },
        ]);
        setAddName("");
        setAddBreed("");
        setAddOwnerName("");
        setAddOwnerPhone("");
        setAddNotes("");
        setAddBirthdate("");
        setShowAdd(false);
        router.refresh();
      }
    } catch {
      setErr("Unable to reach the server. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPet) return;
    if (!editName.trim()) {
      setErr("Please enter the pet's name.");
      return;
    }
    if (!editOwnerName.trim()) {
      setErr("Please enter the owner's name.");
      return;
    }

    setBusy(true);
    setErr(null);

    try {
      const res = await fetch(`/api/pets/${editingPet.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          species: editSpecies,
          breed: editBreed.trim() || null,
          sex: editSex,
          birthdate: editBirthdate.trim() || null,
          owner_name: editOwnerName.trim(),
          owner_phone: editOwnerPhone.trim() || null,
          notes: editNotes.trim() || null,
        }),
      });

      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setErr(sanitizeErrorMessage(body.error, "Could not update pet. Please verify the entered details."));
      } else {
        const updated = await res.json();
        setPets((prev) =>
          prev.map((p) =>
            p.id === editingPet.id
              ? {
                  ...p,
                  ...updated,
                }
              : p,
          ),
        );
        setEditingPet(null);
        router.refresh();
      }
    } catch {
      setErr("Unable to reach the server. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const cats = pets.filter((p) => p.species === "cat").length;
  const dogs = pets.length - cats;
  const shown = species === "all" ? filtered : filtered.filter((p) => p.species === species);
  const pager = usePagination(shown, 12);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pet Profiles"
        description="Registered patients, their RFID tags and latest weights. Open a pet for its profile: weight history, vaccines, due dates and visits."
        actions={
          <div className="flex items-end gap-5">
            <div className="flex items-end gap-3">
              <p className="flex items-baseline gap-1.5">
                <span data-num className="text-[52px] font-light leading-none tracking-[-0.04em] text-ink">
                  {pets.length}
                </span>
                <span className="text-sm text-muted">{pets.length === 1 ? "pet" : "pets"}</span>
              </p>
              <div className="flex flex-col gap-1 pb-1">
                {([["cat", cats], ["dog", dogs]] as const).map(([k, n]) => (
                  <span key={k} className="flex items-center gap-1.5 text-xs text-muted">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "grid size-5 place-items-center rounded-full",
                        k === "cat" ? "bg-ink text-bg" : "border border-ink/30 text-ink",
                      )}
                    >
                      <SpeciesIcon species={k} size={11} className="shrink-0" />
                    </span>
                    <span data-num className="text-ink">{n}</span> {k === "cat" ? (n === 1 ? "cat" : "cats") : n === 1 ? "dog" : "dogs"}
                  </span>
                ))}
              </div>
            </div>
            <Button
              className="h-11! rounded-full! px-5!"
              variant={showAdd ? "secondary" : "primary"}
              onClick={() => {
                setEditingPet(null);
                setShowAdd((s) => !s);
              }}
            >
              {showAdd ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {showAdd ? "Cancel" : "Add pet"}
            </Button>
          </div>
        }
      />

      {showAdd ? (
        <Card title="Add new pet" className="overflow-hidden rounded-[26px]!">
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Name" id="pet-name">
                <Input className="h-11! rounded-full! px-4!"
                  value={addName}
                  onChange={(e) => setAddName(e.target.value)}
                  required
                  placeholder="e.g. Mingming"
                />
              </Field>
              <Field label="Species" id="pet-species">
                <Select className="h-11! rounded-full! pl-4!"
                  value={addSpecies}
                  onChange={(e) => setAddSpecies(e.target.value as "cat" | "dog")}
                >
                  <option value="cat">Cat</option>
                  <option value="dog">Dog</option>
                </Select>
              </Field>
              <Field label="Breed" id="pet-breed">
                <Input className="h-11! rounded-full! px-4!"
                  value={addBreed}
                  onChange={(e) => setAddBreed(e.target.value)}
                  placeholder="e.g. Puspin"
                />
              </Field>
              <Field label="Sex" id="pet-sex">
                <Select className="h-11! rounded-full! pl-4!"
                  value={addSex}
                  onChange={(e) => setAddSex(e.target.value as "male" | "female" | "unknown")}
                >
                  <option value="unknown">Unknown</option>
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                </Select>
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Owner Name" id="pet-owner">
                <Input className="h-11! rounded-full! px-4!"
                  value={addOwnerName}
                  onChange={(e) => setAddOwnerName(e.target.value)}
                  placeholder="Owner name"
                  required
                />
              </Field>
              <Field label="Owner Phone" id="pet-phone">
                <Input className="h-11! rounded-full! px-4!"
                  type="tel"
                  value={addOwnerPhone}
                  onChange={(e) => setAddOwnerPhone(e.target.value)}
                  placeholder="e.g. 0917-123-4567"
                />
              </Field>
              <Field label="Birthdate" id="pet-birthdate">
                <Input className="h-11! rounded-full! px-4!"
                  type="date"
                  value={addBirthdate}
                  onChange={(e) => setAddBirthdate(e.target.value)}
                />
              </Field>
            </div>

            <Field label="Notes" id="pet-notes">
              <Textarea className="rounded-[18px]! px-4!"
                value={addNotes}
                onChange={(e) => setAddNotes(e.target.value)}
                placeholder="Clinic notes, temperament, allergies..."
                rows={2}
              />
            </Field>

            {err ? <p className="text-xs text-bad">{err}</p> : null}

            <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
              <Button className="h-10! rounded-full! px-4!" type="button" variant="ghost" onClick={() => setShowAdd(false)}>
                Cancel
              </Button>
              <Button className="h-10! rounded-full! px-4!" type="submit" disabled={busy}>
                {busy ? "Saving..." : "Save pet"}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      {editingPet ? (
        <Card title={`Edit pet: ${editingPet.name}`} className="overflow-hidden rounded-[26px]!">
          <form onSubmit={handleUpdate} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Name" id="edit-pet-name">
                <Input className="h-11! rounded-full! px-4!"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                  placeholder="e.g. Mingming"
                />
              </Field>
              <Field label="Species" id="edit-pet-species">
                <Select className="h-11! rounded-full! pl-4!"
                  value={editSpecies}
                  onChange={(e) => setEditSpecies(e.target.value as "cat" | "dog")}
                >
                  <option value="cat">Cat</option>
                  <option value="dog">Dog</option>
                </Select>
              </Field>
              <Field label="Breed" id="edit-pet-breed">
                <Input className="h-11! rounded-full! px-4!"
                  value={editBreed}
                  onChange={(e) => setEditBreed(e.target.value)}
                  placeholder="e.g. Puspin"
                />
              </Field>
              <Field label="Sex" id="edit-pet-sex">
                <Select className="h-11! rounded-full! pl-4!"
                  value={editSex}
                  onChange={(e) => setEditSex(e.target.value as "male" | "female" | "unknown")}
                >
                  <option value="unknown">Unknown</option>
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                </Select>
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Owner Name" id="edit-pet-owner">
                <Input className="h-11! rounded-full! px-4!"
                  value={editOwnerName}
                  onChange={(e) => setEditOwnerName(e.target.value)}
                  placeholder="Owner name"
                  required
                />
              </Field>
              <Field label="Owner Phone" id="edit-pet-phone">
                <Input className="h-11! rounded-full! px-4!"
                  type="tel"
                  value={editOwnerPhone}
                  onChange={(e) => setEditOwnerPhone(e.target.value)}
                  placeholder="e.g. 0917-123-4567"
                />
              </Field>
              <Field label="Birthdate" id="edit-pet-birthdate">
                <Input className="h-11! rounded-full! px-4!"
                  type="date"
                  value={editBirthdate}
                  onChange={(e) => setEditBirthdate(e.target.value)}
                />
              </Field>
            </div>

            <Field label="Notes" id="edit-pet-notes">
              <Textarea className="rounded-[18px]! px-4!"
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Clinic notes, temperament, allergies..."
                rows={2}
              />
            </Field>

            {err ? <p className="text-xs text-bad">{err}</p> : null}

            <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
              <Button className="h-10! rounded-full! px-4!" type="button" variant="ghost" onClick={cancelEditing} disabled={busy}>
                <X className="h-4 w-4" />
                Cancel
              </Button>
              <Button className="h-10! rounded-full! px-4!" type="submit" disabled={busy}>
                <Check className="h-4 w-4" />
                {busy ? "Saving changes..." : "Save changes"}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      <div className="glass flex flex-col gap-1 rounded-[28px] p-1 sm:flex-row sm:items-center sm:rounded-full">
        <label className="relative flex min-w-0 flex-1 items-center">
          <Search aria-hidden="true" className="pointer-events-none absolute left-4 h-4 w-4 text-muted" />
          <input
            type="search"
            aria-label="Search pets"
            placeholder="Search name, breed, owner, or tag UID"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-10 w-full rounded-full bg-transparent pl-11 pr-4 text-sm text-ink placeholder:text-muted focus:outline-none focus-visible:bg-panel/60"
          />
        </label>
        <div role="group" aria-label="Filter by species" className="flex shrink-0 gap-0.5">
          {(["all", "cat", "dog"] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={species === k}
              onClick={() => setSpecies(k)}
              className={cn(
                "glass-press flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full px-4 text-sm sm:flex-none",
                species === k ? "bg-accent font-semibold text-accent-ink" : "text-ink hover:bg-ink/5",
              )}
            >
              {k === "all" ? "All" : <SpeciesIcon species={k} className="h-4 w-4" />}
              {k === "cat" ? "Cats" : k === "dog" ? "Dogs" : null}
            </button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="rounded-[26px] border border-dashed border-line p-8">
          <EmptyState title={pets.length === 0 ? "No pets registered yet." : "No pets match your search."} />
        </div>
      ) : (
        <>
        <ul aria-label="Clinic pets" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {pager.pageItems.map((p) => (
            <li
              key={p.id}
              className="group relative flex min-h-[248px] flex-col rounded-[24px] border border-line bg-panel shadow-[var(--card-shadow)] p-5 transition-colors duration-150 hover:border-ink/25"
            >
              <div className="flex items-start justify-between">
                <PetAvatar
                  petId={p.id}
                  name={p.name}
                  species={p.species}
                  photoUpdatedAt={p.photo_updated_at}
                  className="size-14 rounded-[18px]"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => startEditing(p)}
                    aria-label={`Edit ${p.name}`}
                    title={`Edit ${p.name}`}
                    className="relative z-10 grid size-10 place-items-center rounded-full border border-line text-muted transition-colors duration-150 hover:border-ink/30 hover:text-ink"
                  >
                    <Pencil className="h-4 w-4" strokeWidth={1.6} />
                  </button>
                  <span
                    aria-hidden="true"
                    className="grid size-10 place-items-center rounded-full bg-accent text-accent-ink transition-transform duration-200 group-hover:rotate-45"
                  >
                    <ArrowUpRight className="h-[17px] w-[17px]" strokeWidth={1.8} />
                  </span>
                </div>
              </div>

              <Link
                href={`/app/pets/${p.id}`}
                className="mt-4 truncate text-[22px] font-medium leading-tight tracking-[-0.02em] text-ink after:absolute after:inset-0 after:rounded-[26px] focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-accent"
              >
                {p.name}
              </Link>
              <p className="truncate text-xs text-muted">
                <span className="capitalize">{p.species}</span>
                {p.breed ? ` · ${p.breed}` : ""}
                {p.sex !== "unknown" ? ` · ${p.sex === "female" ? "Female" : "Male"}` : ""}
              </p>

              <div className="mt-auto flex items-end justify-between gap-3 pt-5">
                <div className="min-w-0">
                  <p className="truncate text-[13px] text-ink">{p.owner_name || "No owner"}</p>
                  <p data-num className="truncate text-xs text-muted">
                    {p.owner_phone || "No phone"}
                  </p>
                </div>
                <p className="shrink-0 text-right">
                  <span data-num className="text-[34px] font-light leading-none tracking-[-0.03em] text-ink">
                    {p.last_weight_kg === null ? "--" : p.last_weight_kg.toFixed(2)}
                  </span>
                  <span className="ml-1 text-xs text-muted">kg</span>
                </p>
              </div>

              <div className="mt-4 flex flex-wrap gap-1.5 border-t border-line pt-3">
                {p.tag_uids.length > 0 ? (
                  p.tag_uids.map((u) => (
                    <span
                      key={u}
                      data-num
                      className="inline-flex h-6 items-center gap-1 rounded-full bg-surface px-2.5 font-mono text-[11px] text-ink"
                    >
                      <Nfc aria-hidden="true" className="h-3 w-3 text-accent" strokeWidth={1.8} />
                      {u}
                    </span>
                  ))
                ) : (
                  <span className="inline-flex h-6 items-center rounded-full border border-dashed border-line px-2.5 text-[11px] text-muted">
                    No tag
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
        <Pagination page={pager.page} pageCount={pager.pageCount} onChange={pager.setPage} label="pets" />
        </>
      )}
    </div>
  );
}
