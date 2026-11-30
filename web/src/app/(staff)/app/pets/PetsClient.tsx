"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, Pencil, Plus, Search, X } from "lucide-react";
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  Field,
  Input,
  Num,
  PageHeader,
  Select,
  SpeciesIcon,
  Textarea,
  type DataTableColumn,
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
  const searchParams = useSearchParams();
  const [pets, setPets] = useState<PetItem[]>(initialPets);
  const [query, setQuery] = useState("");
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

  const columns: DataTableColumn<PetItem>[] = [
    {
      key: "name",
      header: "Pet",
      render: (r) => (
        <Link
          href={`/app/pets/${r.id}`}
          className="flex items-center gap-2 font-medium text-ink hover:text-accent"
        >
          <SpeciesIcon species={r.species} className="h-4 w-4 text-accent" />
          <span>{r.name}</span>
        </Link>
      ),
    },
    {
      key: "species",
      header: "Species / Breed",
      render: (r) => (
        <span className="text-muted">
          <span className="capitalize text-ink">{r.species}</span>
          {r.breed ? ` · ${r.breed}` : ""}
        </span>
      ),
    },
    {
      key: "owner_name",
      header: "Owner",
      render: (r) => (
        <span className="text-ink">
          {r.owner_name || "—"}
          {r.owner_phone ? (
            <span className="ml-1 text-xs text-muted">({r.owner_phone})</span>
          ) : null}
        </span>
      ),
    },
    {
      key: "tags",
      header: "NFC Tag",
      render: (r) =>
        r.tag_uids.length > 0 ? (
          <span data-num className="font-mono text-xs text-ink">
            {r.tag_uids.join(", ")}
          </span>
        ) : (
          <span className="text-xs text-muted">Unassigned</span>
        ),
    },
    {
      key: "last_weight_kg",
      header: "Last weight",
      align: "right",
      render: (r) => <Num value={r.last_weight_kg} unit="kg" digits={2} />,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (r) => (
        <div className="flex items-center justify-end gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => startEditing(r)}
            aria-label={`Edit ${r.name}`}
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pets"
        description="Registered clinic patients, NFC tags, and latest recorded weights."
        actions={
          <Button
            variant={showAdd ? "ghost" : "primary"}
            onClick={() => {
              setEditingPet(null);
              setShowAdd((s) => !s);
            }}
          >
            <Plus className="h-4 w-4" />
            {showAdd ? "Cancel" : "Add pet"}
          </Button>
        }
      />

      {showAdd ? (
        <Card title="Add new pet">
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Name" id="pet-name">
                <Input
                  value={addName}
                  onChange={(e) => setAddName(e.target.value)}
                  required
                  placeholder="e.g. Mingming"
                />
              </Field>
              <Field label="Species" id="pet-species">
                <Select
                  value={addSpecies}
                  onChange={(e) => setAddSpecies(e.target.value as "cat" | "dog")}
                >
                  <option value="cat">Cat</option>
                  <option value="dog">Dog</option>
                </Select>
              </Field>
              <Field label="Breed" id="pet-breed">
                <Input
                  value={addBreed}
                  onChange={(e) => setAddBreed(e.target.value)}
                  placeholder="e.g. Puspin"
                />
              </Field>
              <Field label="Sex" id="pet-sex">
                <Select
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
                <Input
                  value={addOwnerName}
                  onChange={(e) => setAddOwnerName(e.target.value)}
                  placeholder="Owner name"
                  required
                />
              </Field>
              <Field label="Owner Phone" id="pet-phone">
                <Input
                  type="tel"
                  value={addOwnerPhone}
                  onChange={(e) => setAddOwnerPhone(e.target.value)}
                  placeholder="e.g. 0917-123-4567"
                />
              </Field>
              <Field label="Birthdate" id="pet-birthdate">
                <Input
                  type="date"
                  value={addBirthdate}
                  onChange={(e) => setAddBirthdate(e.target.value)}
                />
              </Field>
            </div>

            <Field label="Notes" id="pet-notes">
              <Textarea
                value={addNotes}
                onChange={(e) => setAddNotes(e.target.value)}
                placeholder="Clinic notes, temperament, allergies..."
                rows={2}
              />
            </Field>

            {err ? <p className="text-xs text-bad">{err}</p> : null}

            <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
              <Button type="button" variant="ghost" onClick={() => setShowAdd(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Saving..." : "Save pet"}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      {editingPet ? (
        <Card title={`Edit pet: ${editingPet.name}`}>
          <form onSubmit={handleUpdate} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Name" id="edit-pet-name">
                <Input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                  placeholder="e.g. Mingming"
                />
              </Field>
              <Field label="Species" id="edit-pet-species">
                <Select
                  value={editSpecies}
                  onChange={(e) => setEditSpecies(e.target.value as "cat" | "dog")}
                >
                  <option value="cat">Cat</option>
                  <option value="dog">Dog</option>
                </Select>
              </Field>
              <Field label="Breed" id="edit-pet-breed">
                <Input
                  value={editBreed}
                  onChange={(e) => setEditBreed(e.target.value)}
                  placeholder="e.g. Puspin"
                />
              </Field>
              <Field label="Sex" id="edit-pet-sex">
                <Select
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
                <Input
                  value={editOwnerName}
                  onChange={(e) => setEditOwnerName(e.target.value)}
                  placeholder="Owner name"
                  required
                />
              </Field>
              <Field label="Owner Phone" id="edit-pet-phone">
                <Input
                  type="tel"
                  value={editOwnerPhone}
                  onChange={(e) => setEditOwnerPhone(e.target.value)}
                  placeholder="e.g. 0917-123-4567"
                />
              </Field>
              <Field label="Birthdate" id="edit-pet-birthdate">
                <Input
                  type="date"
                  value={editBirthdate}
                  onChange={(e) => setEditBirthdate(e.target.value)}
                />
              </Field>
            </div>

            <Field label="Notes" id="edit-pet-notes">
              <Textarea
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Clinic notes, temperament, allergies..."
                rows={2}
              />
            </Field>

            {err ? <p className="text-xs text-bad">{err}</p> : null}

            <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
              <Button type="button" variant="ghost" onClick={cancelEditing} disabled={busy}>
                <X className="h-4 w-4" />
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                <Check className="h-4 w-4" />
                {busy ? "Saving changes..." : "Save changes"}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <Input
          type="search"
          aria-label="Search pets"
          placeholder="Search name, breed, owner, or UID..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="pl-9"
        />
      </div>

      <DataTable
        columns={columns}
        rows={filtered}
        rowKey={(r) => r.id}
        caption="Clinic pets"
        empty={<EmptyState title="No pets match your search." />}
      />
    </div>
  );
}
