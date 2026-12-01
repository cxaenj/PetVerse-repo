"use client";

import { useState } from "react";
import { Button, Field, Input, Select, Textarea } from "@/components/app";
import { ErrorNote } from "../_ui/shared";

export type PetFields = {
  name: string;
  species: "cat" | "dog";
  breed: string;
  sex: "male" | "female" | "unknown";
  birthdate: string;
  owner_name: string;
  owner_phone: string;
  notes: string;
};

export const EMPTY_PET: PetFields = {
  name: "",
  species: "cat",
  breed: "",
  sex: "unknown",
  birthdate: "",
  owner_name: "",
  owner_phone: "",
  notes: "",
};

/** Body for POST /api/pets and PATCH /api/pets/{id}: trimmed, blanks as null. */
export function petBody(f: PetFields) {
  return {
    name: f.name.trim(),
    species: f.species,
    breed: f.breed.trim() || null,
    sex: f.sex,
    birthdate: f.birthdate.trim() || null,
    owner_name: f.owner_name.trim(),
    owner_phone: f.owner_phone.trim() || null,
    notes: f.notes.trim() || null,
  };
}

type Props = {
  initial: PetFields;
  submitLabel: string;
  onSubmit: (f: PetFields) => Promise<void>;
  onCancel: () => void;
};

/** Pet and owner details. Name and owner are required; the rest is optional. */
export function PetForm({ initial, submitLabel, onSubmit, onCancel }: Props) {
  const [f, setF] = useState<PetFields>(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [missing, setMissing] = useState<{ name?: boolean; owner?: boolean }>({});
  const set = <K extends keyof PetFields>(k: K, v: PetFields[K]) => setF((p) => ({ ...p, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const m = { name: !f.name.trim(), owner: !f.owner_name.trim() };
    setMissing(m);
    if (m.name || m.owner) return;
    setBusy(true);
    setErr(null);
    try {
      await onSubmit(f);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not save. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="pet-name" label="Pet name" error={missing.name ? "Enter the pet's name." : undefined}>
          <Input value={f.name} onChange={(e) => set("name", e.target.value)} maxLength={80} autoComplete="off" required />
        </Field>
        <Field id="pet-species" label="Species">
          <Select value={f.species} onChange={(e) => set("species", e.target.value as PetFields["species"])}>
            <option value="cat">Cat</option>
            <option value="dog">Dog</option>
          </Select>
        </Field>
        <Field id="pet-breed" label="Breed" hint="Optional">
          <Input value={f.breed} onChange={(e) => set("breed", e.target.value)} maxLength={80} autoComplete="off" />
        </Field>
        <Field id="pet-sex" label="Sex">
          <Select value={f.sex} onChange={(e) => set("sex", e.target.value as PetFields["sex"])}>
            <option value="unknown">Unknown</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
          </Select>
        </Field>
        <Field id="pet-birthdate" label="Birthdate" hint="Optional">
          <Input type="date" value={f.birthdate} onChange={(e) => set("birthdate", e.target.value)} />
        </Field>
        <div aria-hidden="true" className="hidden sm:block" />
        <Field id="pet-owner" label="Owner name" error={missing.owner ? "Enter the owner's name." : undefined}>
          <Input value={f.owner_name} onChange={(e) => set("owner_name", e.target.value)} maxLength={80} autoComplete="off" required />
        </Field>
        <Field id="pet-phone" label="Owner phone" hint="Optional">
          <Input type="tel" value={f.owner_phone} onChange={(e) => set("owner_phone", e.target.value)} maxLength={40} autoComplete="off" />
        </Field>
      </div>
      <Field id="pet-notes" label="Notes" hint="Optional, up to 500 characters">
        <Textarea value={f.notes} onChange={(e) => set("notes", e.target.value)} maxLength={500} rows={3} />
      </Field>
      <ErrorNote>{err}</ErrorNote>
      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? "Saving..." : submitLabel}
        </Button>
      </div>
    </form>
  );
}
