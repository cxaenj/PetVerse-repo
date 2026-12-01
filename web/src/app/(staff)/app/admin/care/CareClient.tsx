"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FlaskConical, Pencil, Plus, Syringe, type LucideIcon } from "lucide-react";
import { Button, Card, Chip, EmptyState, Field, Input, Select, sendJson, useLiveRefresh } from "@/components/app";
import { Dialog } from "../_ui/Dialog";
import { ErrorNote, intervalText, SectionHeader, SPECIES_LABEL } from "../_ui/shared";

export type AdminCareItem = {
  id: number;
  name: string;
  kind: "vaccine" | "test";
  species: "cat" | "dog" | "both";
  interval_days: number;
  active: boolean;
};

type Draft = { name: string; kind: AdminCareItem["kind"]; species: AdminCareItem["species"]; amount: string; unit: "days" | "months" };

const toDraft = (c: AdminCareItem): Draft =>
  c.interval_days % 30 === 0
    ? { name: c.name, kind: c.kind, species: c.species, amount: String(c.interval_days / 30), unit: "months" }
    : { name: c.name, kind: c.kind, species: c.species, amount: String(c.interval_days), unit: "days" };

function CareForm({ initial, submitLabel, onSubmit, onCancel }: { initial: Draft; submitLabel: string; onSubmit: (body: Omit<AdminCareItem, "id" | "active">) => Promise<void>; onCancel: () => void }) {
  const [d, setD] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [check, setCheck] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));
  const n = Number(d.amount);
  const days = Number.isInteger(n) && n > 0 ? (d.unit === "months" ? n * 30 : n) : null;
  const nameErr = check && !d.name.trim() ? "Enter a name." : undefined;
  const intervalErr = check && (!days || days > 3650) ? "Enter a whole number between 1 day and 10 years." : undefined;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setCheck(true);
    if (!d.name.trim() || !days || days > 3650) return;
    setBusy(true);
    setErr(null);
    try {
      await onSubmit({ name: d.name.trim(), kind: d.kind, species: d.species, interval_days: days });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Field id="care-name" label="Name" error={nameErr}>
        <Input value={d.name} onChange={(e) => set("name", e.target.value)} maxLength={80} placeholder="Rabies booster" autoComplete="off" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="care-kind" label="Type">
          <Select value={d.kind} onChange={(e) => set("kind", e.target.value as Draft["kind"])}>
            <option value="vaccine">Vaccine</option>
            <option value="test">Test</option>
          </Select>
        </Field>
        <Field id="care-species" label="For">
          <Select value={d.species} onChange={(e) => set("species", e.target.value as Draft["species"])}>
            <option value="both">Cats and dogs</option>
            <option value="cat">Cats</option>
            <option value="dog">Dogs</option>
          </Select>
        </Field>
      </div>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-[13px] font-medium text-ink">Repeat every</legend>
        <div className="grid grid-cols-2 gap-2">
          <Field id="care-amount" label={<span className="sr-only">Amount</span>} error={intervalErr}>
            <Input type="number" inputMode="numeric" min={1} value={d.amount} onChange={(e) => set("amount", e.target.value)} data-num />
          </Field>
          <Field id="care-unit" label={<span className="sr-only">Unit</span>}>
            <Select value={d.unit} onChange={(e) => set("unit", e.target.value as Draft["unit"])}>
              <option value="months">months</option>
              <option value="days">days</option>
            </Select>
          </Field>
        </div>
        {days ? (
          <p data-num className="text-xs text-muted">
            Next due date is set {days} days after it is given.
          </p>
        ) : null}
      </fieldset>
      <ErrorNote>{err}</ErrorNote>
      <div className="flex justify-end gap-2">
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

function Group({ title, icon, items, onEdit, onToggle, busy }: { title: string; icon: LucideIcon; items: AdminCareItem[]; onEdit: (c: AdminCareItem) => void; onToggle: (c: AdminCareItem) => void; busy: number | null }) {
  return (
    <Card title={title} padded={false}>
      {items.length === 0 ? (
        <EmptyState icon={icon} title={`No ${title.toLowerCase()} yet.`} className="py-8" />
      ) : (
        <ul className="divide-y divide-line">
          {items.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className={c.active ? "font-medium text-ink" : "font-medium text-muted line-through decoration-muted/50"}>{c.name}</p>
                <p className="text-xs text-muted">
                  {SPECIES_LABEL[c.species]} · <span data-num>{intervalText(c.interval_days)}</span>
                </p>
              </div>
              {c.active ? null : <Chip tone="idle">Retired</Chip>}
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="sm" onClick={() => onEdit(c)} aria-label={`Edit ${c.name}`}>
                  <Pencil aria-hidden="true" strokeWidth={1.6} />
                  Edit
                </Button>
                <Button variant="secondary" size="sm" disabled={busy === c.id} onClick={() => onToggle(c)} aria-label={`${c.active ? "Retire" : "Restore"} ${c.name}`}>
                  {busy === c.id ? "Saving..." : c.active ? "Retire" : "Restore"}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function CareClient({ items }: { items: AdminCareItem[] }) {
  const router = useRouter();
  useLiveRefresh(["care"]);
  const [dialog, setDialog] = useState<{ mode: "add" } | { mode: "edit"; item: AdminCareItem } | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Active first, then by name.
  const sorted = (kind: AdminCareItem["kind"]) =>
    items.filter((c) => c.kind === kind).sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));

  async function toggle(c: AdminCareItem) {
    setBusy(c.id);
    setErr(null);
    try {
      await sendJson(`/api/admin/care-items/${c.id}`, { active: !c.active }, "PATCH");
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not update.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <SectionHeader
        title="Care schedules"
        description="Vaccines and tests the clinic gives, and how often. Giving one in a visit sets the pet's next due date. Retired items stay in history but can't be given."
        actions={
          <Button onClick={() => setDialog({ mode: "add" })}>
            <Plus aria-hidden="true" strokeWidth={1.8} />
            Add item
          </Button>
        }
      />
      <ErrorNote>{err}</ErrorNote>
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <Group title="Vaccines" icon={Syringe} items={sorted("vaccine")} onEdit={(item) => setDialog({ mode: "edit", item })} onToggle={toggle} busy={busy} />
        <Group title="Tests" icon={FlaskConical} items={sorted("test")} onEdit={(item) => setDialog({ mode: "edit", item })} onToggle={toggle} busy={busy} />
      </div>

      <Dialog open={dialog !== null} onClose={() => setDialog(null)} title={dialog?.mode === "edit" ? `Edit ${dialog.item.name}` : "Add care item"}>
        {dialog ? (
          <CareForm
            key={dialog.mode === "edit" ? dialog.item.id : "new"}
            initial={dialog.mode === "edit" ? toDraft(dialog.item) : { name: "", kind: "vaccine", species: "both", amount: "12", unit: "months" }}
            submitLabel={dialog.mode === "edit" ? "Save changes" : "Add item"}
            onCancel={() => setDialog(null)}
            onSubmit={async (body) => {
              if (dialog.mode === "edit") await sendJson(`/api/admin/care-items/${dialog.item.id}`, body, "PATCH");
              else await sendJson("/api/admin/care-items", body);
              setDialog(null);
              router.refresh();
            }}
          />
        ) : null}
      </Dialog>
    </div>
  );
}
