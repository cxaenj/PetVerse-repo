"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Pencil, X } from "lucide-react";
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
  StatusBadge,
  Textarea,
  type DataTableColumn,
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

  const visitColumns: DataTableColumn<(typeof pet.visits)[number]>[] = [
    {
      key: "id",
      header: "Visit",
      render: (v) => (
        <span data-num className="font-mono text-xs text-ink">
          #{v.id}
        </span>
      ),
    },
    {
      key: "reason",
      header: "Reason",
      render: (v) => <span className="text-ink">{v.reason || "Intake check"}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (v) => <StatusBadge tone={v.status === "open" ? "ok" : "idle"}>{v.status}</StatusBadge>,
    },
    {
      key: "opened_at",
      header: "Opened",
      align: "right",
      render: (v) => (
        <span data-num className="text-xs text-muted">
          {v.opened_at.slice(0, 16).replace("T", " ")}
        </span>
      ),
    },
  ];

  const measurementColumns: DataTableColumn<(typeof pet.measurements)[number]>[] = [
    {
      key: "measurement_id",
      header: "ID",
      render: (m) => (
        <span data-num className="font-mono text-xs text-muted">
          {m.measurement_id}
        </span>
      ),
    },
    {
      key: "tare_mode",
      header: "Tare",
      render: (m) => (
        <StatusBadge tone={m.tare_mode === "carrier" ? "warn" : "idle"}>{m.tare_mode}</StatusBadge>
      ),
    },
    {
      key: "weight_kg",
      header: "Weight",
      align: "right",
      render: (m) => <Num value={m.weight_kg} unit="kg" digits={3} className="font-medium text-ink" />,
    },
    {
      key: "captured_at",
      header: "Captured",
      align: "right",
      render: (m) => (
        <span data-num className="text-xs text-muted">
          {m.captured_at.slice(0, 16).replace("T", " ")}
        </span>
      ),
    },
  ];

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
                  className="rounded-md border border-line bg-panel px-2.5 py-1 font-mono text-xs text-ink"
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
        <Card title={`Edit details for ${pet.name}`}>
          <form onSubmit={handleUpdate} className="space-y-4">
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
              <Button type="button" variant="ghost" onClick={cancelEditing} disabled={busy}>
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

      {!isEditing && pet.notes ? (
        <Card title="Notes">
          <p className="whitespace-pre-wrap text-sm text-ink">{pet.notes}</p>
        </Card>
      ) : null}

      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink">Weight history</h2>
          <span data-num className="text-xs text-muted">
            {pet.measurements.length} measurements
          </span>
        </div>
        <PetWeightChart points={chartPoints} />
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-2">
          <h2 className="text-sm font-semibold text-ink">Measurements</h2>
          <DataTable
            columns={measurementColumns}
            rows={pet.measurements}
            rowKey={(m) => m.measurement_id}
            caption="Pet measurements"
            empty={<EmptyState title="No measurements yet." />}
          />
        </div>

        <div className="space-y-2">
          <h2 className="text-sm font-semibold text-ink">Visits</h2>
          <DataTable
            columns={visitColumns}
            rows={pet.visits}
            rowKey={(v) => v.id}
            caption="Pet visits"
            empty={<EmptyState title="No visits yet." />}
          />
        </div>
      </div>
    </div>
  );
}
