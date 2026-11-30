import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Nfc, Plus, RotateCcw } from "lucide-react";
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  Field,
  Input,
  Num,
  PageHeader,
  PawGlyph,
  Select,
  SpeciesIcon,
  SpeciesRuler,
  StatusBadge,
  type DataTableColumn,
  type Species,
} from "@/components/app";
import { MotionLab } from "./MotionLab";

export const metadata: Metadata = { title: "UI kit" };

// Sample values for this page only. Nothing here comes from the database.
type Row = { id: number; name: string; species: Species; breed: string; last: number | null; seen: string; status: "saved" | "pending" | "failed" };

const ROWS: Row[] = [
  { id: 1, name: "Mingming", species: "cat", breed: "Puspin", last: 4.3, seen: "09:42", status: "saved" },
  { id: 2, name: "Bantay", species: "dog", breed: "Aspin", last: 18.65, seen: "09:31", status: "saved" },
  { id: 3, name: "Kuting", species: "cat", breed: "Siamese mix", last: null, seen: "09:12", status: "pending" },
  { id: 4, name: "Choco", species: "dog", breed: "Aspin", last: 11.2, seen: "08:58", status: "failed" },
  { id: 5, name: "Pipay", species: "dog", breed: "Pomeranian", last: 1.84, seen: "08:40", status: "saved" },
];

const STATUS = {
  saved: <StatusBadge tone="ok">Saved</StatusBadge>,
  pending: <StatusBadge tone="idle">Not weighed</StatusBadge>,
  failed: <StatusBadge tone="bad">Save failed</StatusBadge>,
};

const COLUMNS: DataTableColumn<Row>[] = [
  {
    key: "name",
    header: "Pet",
    render: (r) => (
      <span className="flex items-center gap-2">
        <SpeciesIcon species={r.species} />
        <span className="font-medium">{r.name}</span>
      </span>
    ),
  },
  { key: "breed", header: "Breed", render: (r) => <span className="text-muted">{r.breed}</span> },
  { key: "last", header: "Last weight", align: "right", render: (r) => <Num value={r.last} unit="kg" /> },
  { key: "seen", header: "Checked in", align: "right", render: (r) => <span data-num>{r.seen}</span> },
  { key: "status", header: "Status", render: (r) => STATUS[r.status] },
];

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="border-t border-line py-6 first:border-t-0 first:pt-0">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 className="text-base font-medium text-ink">{title}</h2>
        {note ? <p className="text-xs text-muted">{note}</p> : null}
      </div>
      {children}
    </section>
  );
}

export default function UiKitPage() {
  return (
    <>
      <PageHeader
        title="UI kit"
        description="Every staff-app component in its main states. Sample values only."
        actions={
          <>
            <Button variant="secondary" size="sm">
              <RotateCcw aria-hidden="true" /> Reset
            </Button>
            <Button size="sm">
              <Plus aria-hidden="true" /> Add pet
            </Button>
          </>
        }
      />

      <Section title="Weight readout" note="Num, PawGlyph, SpeciesRuler">
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Mingming" actions={<StatusBadge tone="ok">Stable</StatusBadge>}>
            <div className="flex items-end justify-between gap-4">
              <Num value={4.3} unit="kg" className="text-5xl font-medium leading-none tracking-[-0.02em]" />
              <PawGlyph count={8} stable size={32} withLabel />
            </div>
            <SpeciesRuler species="cat" weightKg={4.3} className="mt-6" />
          </Card>
          <Card title="Bantay" actions={<StatusBadge tone="warn">Settling</StatusBadge>}>
            <div className="flex items-end justify-between gap-4">
              <Num value={23.84} unit="kg" className="text-5xl font-medium leading-none tracking-[-0.02em]" />
              <PawGlyph count={5} stable={false} size={32} withLabel />
            </div>
            <SpeciesRuler species="dog" weightKg={23.84} className="mt-6" />
          </Card>
        </div>
      </Section>

      <Section title="Paw glyph" note="Toes fill every two steady samples">
        <ul className="flex flex-wrap gap-x-8 gap-y-4">
          {[0, 2, 4, 6].map((n) => (
            <li key={n}>
              <PawGlyph count={n} stable={false} withLabel />
            </li>
          ))}
          <li>
            <PawGlyph count={8} stable withLabel />
          </li>
        </ul>
      </Section>

      <Section title="Ruler edge cases">
        <div className="grid gap-6 md:grid-cols-2">
          <SpeciesRuler species="cat" weightKg={null} />
          <SpeciesRuler species="cat" weightKg={12.4} />
        </div>
      </Section>

      <Section title="Status and numbers">
        <div className="grid items-start gap-6 md:grid-cols-2">
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <StatusBadge tone="ok">Saved</StatusBadge>
            <StatusBadge tone="warn">Weak signal</StatusBadge>
            <StatusBadge tone="bad">Offline</StatusBadge>
            <StatusBadge tone="idle">Not weighed</StatusBadge>
            <StatusBadge tone="info">In carrier</StatusBadge>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
            <dt className="text-muted">Weight</dt>
            <dd className="text-right"><Num value={4.3} unit="kg" /></dd>
            <dt className="text-muted">Change since last visit</dt>
            <dd className="text-right"><Num value={-0.15} unit="kg" /></dd>
            <dt className="text-muted">Signal</dt>
            <dd className="text-right"><Num value={-61} unit="dBm" digits={0} /></dd>
            <dt className="text-muted">Reference weight</dt>
            <dd className="text-right"><Num value={null} unit="kg" /></dd>
          </dl>
        </div>
      </Section>

      <Section title="Table" note="Rows link to the pet; numbers right-aligned">
        <DataTable columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} rowHref={(r) => `/app/pets/${r.id}`} caption="Pets checked in today" />
        <DataTable
          className="mt-4"
          columns={COLUMNS}
          rows={[]}
          empty={<EmptyState title="No visits yet today.">Pets show up here after their tag is scanned.</EmptyState>}
        />
      </Section>

      <Section title="Empty state">
        <Card padded={false}>
          <EmptyState
            icon={Nfc}
            title="No pet on the scale."
            action={<Button variant="secondary" size="sm">Open device status</Button>}
          >
            Tap a tag to start.
          </EmptyState>
        </Card>
      </Section>

      <Section title="Form">
        <Card title="Register tag 04A1B2C3" className="max-w-xl">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="pet" label="Pet" hint="Only pets without a tag are listed.">
              <Select defaultValue="1">
                <option value="1">Mingming (cat)</option>
                <option value="2">Bantay (dog)</option>
              </Select>
            </Field>
            <Field id="ref" label="Reference weight" error="Enter a weight between 0.1 and 60 kg.">
              <Input inputMode="decimal" defaultValue="72" />
            </Field>
            <Field id="owner" label="Owner name" className="sm:col-span-2">
              <Input placeholder="Full name" />
            </Field>
          </div>
          <div className="mt-5 flex items-center justify-end gap-2">
            <Button variant="ghost">Cancel</Button>
            <Button>Register tag</Button>
          </div>
        </Card>
      </Section>

      <Section title="Motion" note="Apple spring, timing and gesture physics from src/lib/motion">
        <MotionLab />
      </Section>

      <Section title="Buttons and species">
        <div className="flex flex-wrap items-center gap-3">
          <Button>Save weight</Button>
          <Button variant="secondary">Retry</Button>
          <Button variant="ghost">Cancel</Button>
          <Button size="sm">Small</Button>
          <Button disabled>Disabled</Button>
          <span className="ml-2 flex items-center gap-3 text-sm text-muted">
            <SpeciesIcon species="cat" /> <SpeciesIcon species="dog" />
          </span>
        </div>
      </Section>
    </>
  );
}
