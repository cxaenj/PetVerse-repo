"use client";

import { useCallback, useEffect, useMemo, useState, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Check, CheckCircle2, ClipboardList, Lock, Nfc, OctagonAlert, Phone, Scale, Syringe, Undo2, UserRound } from "lucide-react";
import {
  Breadcrumb,
  Button,
  Card,
  Chip,
  cn,
  DueBadge,
  Field,
  fmtDate,
  fmtDateTime,
  fmtTime,
  Input,
  Num,
  PageHeader,
  PetAvatar,
  pctText,
  SpeciesIcon,
  sendJson,
  StageBadge,
  Textarea,
  useLiveRefresh,
  WeightBadge,
} from "@/components/app";
import type { getVisitRecord } from "@/server/clinic";

type VisitRecord = NonNullable<Awaited<ReturnType<typeof getVisitRecord>>>;
type CareItem = VisitRecord["items"][number];
type GivenRow = VisitRecord["given"][number];
type Fields = { reason: string; notes: string; diagnosis: string };

const fieldsOf = (r: VisitRecord): Fields => ({
  reason: r.visit.reason ?? "",
  notes: r.visit.notes ?? "",
  diagnosis: r.visit.diagnosis ?? "",
});

/** "Every year", "Every 6 months", "Every 14 days". */
function intervalText(days: number) {
  if (days % 365 === 0) return days === 365 ? "Every year" : `Every ${days / 365} years`;
  if (days % 30 === 0) return days === 30 ? "Every month" : `Every ${days / 30} months`;
  return days === 1 ? "Every day" : `Every ${days} days`;
}

const nextDueFromToday = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

export function VisitRecordClient({ record, canEdit, queueHref }: { record: VisitRecord; canEdit: boolean; queueHref: string }) {
  const router = useRouter();
  // New scale readings, stage changes and saves elsewhere refresh this page; form state stays local.
  useLiveRefresh(["queue"]);

  const { visit, pet, weight } = record;
  const [baseline, setBaseline] = useState<Fields>(() => fieldsOf(record));
  const [fields, setFields] = useState<Fields>(baseline);
  const [give, setGive] = useState<Set<number>>(new Set());
  const [remove, setRemove] = useState<Set<number>>(new Set());
  const [given, setGiven] = useState<GivenRow[]>(record.given);
  useEffect(() => setGiven(record.given), [record.given]);

  const [busy, setBusy] = useState<"save" | "done" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  const dirty =
    fields.reason !== baseline.reason || fields.notes !== baseline.notes || fields.diagnosis !== baseline.diagnosis ||
    give.size > 0 || remove.size > 0;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = (k: keyof Fields) => (e: { target: { value: string } }) => {
    setFields((f) => ({ ...f, [k]: e.target.value }));
    setSavedAt(null);
  };
  const toggle = (setter: typeof setGive, id: number) => {
    setter((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setSavedAt(null);
  };

  const submit = useCallback(async (done: boolean) => {
    if (!canEdit || busy) return;
    setBusy(done ? "done" : "save");
    setError(null);
    try {
      const res = await sendJson<VisitRecord>(`/api/visits/${visit.id}`, {
        ...fields,
        give: [...give],
        remove: [...remove],
        ...(done ? { done: true } : {}),
      }, "PATCH");
      const fresh = fieldsOf(res);
      setBaseline(fresh);
      setFields(fresh);
      setGive(new Set());
      setRemove(new Set());
      setGiven(res.given);
      setSavedAt(new Date().toISOString());
      if (done) router.push(queueHref);
      else router.refresh();
    } catch (e) {
      setError((e as Error).message || "Could not save the visit record.");
    } finally {
      setBusy(null);
    }
  }, [canEdit, busy, visit.id, fields, give, remove, router, queueHref]);

  // Cmd/Ctrl+S saves.
  useEffect(() => {
    if (!canEdit) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void submit(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canEdit, submit]);

  const guardLeave = (e: MouseEvent) => {
    if (dirty && !window.confirm("You have unsaved changes. Leave without saving?")) e.preventDefault();
  };

  const groups = useMemo(() => {
    const byKind = { vaccine: [] as CareItem[], test: [] as CareItem[] };
    for (const i of record.items) byKind[i.kind].push(i);
    // An item given at this visit stays listed even if it was later switched off in Admin.
    for (const g of given) {
      if (!record.items.some((i) => i.id === g.item_id)) {
        byKind[g.kind].push({ id: g.item_id, name: g.item_name, kind: g.kind, species: pet.species, interval_days: 0, active: false });
      }
    }
    return [
      { key: "vaccine", title: "Vaccines", items: byKind.vaccine },
      { key: "test", title: "Tests", items: byKind.test },
    ].filter((g) => g.items.length > 0);
  }, [record.items, given, pet.species]);

  const held = weight?.save_status === "held";
  const ro = !canEdit;

  return (
    <div>
      <PageHeader
        title="Visit Record"
        description={<Breadcrumb items={[{ label: "Vet Queue", href: queueHref, onClick: guardLeave }, { label: "Visit Record" }]} />}
      />

      <Card className="mb-6">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center">
          <PetAvatar petId={pet.id} name={pet.name} species={pet.species} photoUpdatedAt={pet.photo_updated_at} className="size-32 rounded-[18px]" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-[36px] font-bold leading-none tracking-[-0.03em] text-ink">{pet.name}</h2>
              {record.tag_uid ? (
                <span data-num title="Tag" className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-3 font-mono text-[13px] text-ink">
                  <Nfc aria-hidden="true" size={14} strokeWidth={1.7} />
                  {record.tag_uid}
                </span>
              ) : null}
              <StageBadge stage={visit.stage} />
            </div>
            <p className="mt-3 flex items-center gap-2.5 text-[16px] text-ink">
              <SpeciesIcon species={pet.species} className="h-5 w-5 text-warn-ink" />
              {pet.species === "cat" ? "Cat" : "Dog"}
              {pet.breed ? ` \u2022 ${pet.breed}` : ""}
            </p>
            <p data-num className="mt-2 text-sm text-muted">
              Queue no. {visit.queue_no ?? "–"} · Opened {fmtDateTime(visit.opened_at)}
              {record.vet_name ? ` · ${record.vet_name}` : ""}
            </p>
          </div>
          <div className="flex flex-col gap-3 text-[16px] text-ink lg:border-l lg:border-line lg:pl-8">
            <p className="flex items-center gap-3">
              <UserRound aria-hidden="true" size={22} strokeWidth={1.6} className="text-ink/80" />
              Owner: {pet.owner_name}
            </p>
            {pet.owner_phone ? (
              <a href={`tel:${pet.owner_phone}`} data-num className="flex items-center gap-3 hover:text-accent">
                <Phone aria-hidden="true" size={22} strokeWidth={1.6} className="text-ink/80" />
                {pet.owner_phone}
              </a>
            ) : null}
            <Link href={`/app/pets/${pet.id}`} onClick={guardLeave} className="inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline underline-offset-2">
              Pet profile
              <ArrowUpRight aria-hidden="true" size={15} />
            </Link>
          </div>
          <div className="flex items-center gap-3 rounded-[16px] bg-head px-5 py-4 text-head-ink">
            <Scale aria-hidden="true" size={30} strokeWidth={1.6} />
            <div>
              <p className="text-[17px] font-semibold">
                Last weight: {record.expected_kg === null ? "none" : <Num value={record.expected_kg} unit="kg" />}
              </p>
              <p className="text-sm text-ink/70">{record.expected_kg === null ? "First visit" : "From the last visit"}</p>
            </div>
          </div>
        </div>
      </Card>

      {ro ? (
        <p className="mb-4 flex items-center gap-2 rounded-[18px] border border-info/30 bg-info/10 px-4 py-2.5 text-sm text-info">
          <Lock aria-hidden="true" size={15} />
          Only vets can edit the visit record.
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:grid-rows-[auto_auto_1fr]">
        {/* Today's weight */}
        <Card icon={Scale} title="Today's Weight" className="lg:col-start-2 lg:row-start-1">
          {weight ? (
            <div>
              <Num value={weight.weight_kg} unit="kg" className="text-[44px] font-normal leading-none tracking-[-0.03em] text-ink" />
              <p className="mt-2 flex items-center gap-1.5 text-xs text-muted">
                <Scale aria-hidden="true" size={13} />
                From the scale at <span data-num className="tabular-nums">{fmtTime(weight.captured_at)}</span>
              </p>
              <dl className="mt-4 space-y-2 border-t border-line pt-3 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">Expected</dt>
                  <dd>{record.expected_kg === null ? <span className="text-muted">No earlier visit</span> : <Num value={record.expected_kg} unit="kg" />}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">Change</dt>
                  <dd>{record.pct === null ? <span className="text-muted">–</span> : <span data-num className="tabular-nums">{pctText(record.pct)}</span>}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">Status</dt>
                  <dd><WeightBadge status={record.weight_status} pct={null} /></dd>
                </div>
              </dl>
              {held ? (
                <div role="alert" className="mt-4 rounded-[18px] border border-bad/30 bg-bad/10 p-3 text-sm text-bad">
                  <p className="flex items-center gap-1.5 font-medium">
                    <OctagonAlert aria-hidden="true" size={15} />
                    Reading held
                  </p>
                  <p className="mt-1 text-[13px]">
                    This weight is far from what {pet.name} usually weighs. It may be the wrong pet on the scale.
                  </p>
                  <Link href="/app/flags" onClick={guardLeave} className="mt-2 inline-flex items-center gap-1 font-medium underline underline-offset-2">
                    Check it on Flags
                    <ArrowUpRight aria-hidden="true" size={14} />
                  </Link>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="py-2">
              <p className="flex items-center gap-2 text-[15px] font-medium text-ink">
                <Scale aria-hidden="true" size={18} className="text-muted" />
                Waiting for the scale
              </p>
              <p className="mt-1.5 text-sm text-muted">
                The weight fills in here on its own when {pet.name} is weighed.
                {record.expected_kg !== null ? <> Expected about <Num value={record.expected_kg} unit="kg" />.</> : null}
              </p>
            </div>
          )}
        </Card>

        {/* Form */}
        <div className="space-y-4 lg:col-start-1 lg:row-span-3 lg:row-start-1">
          <Card icon={ClipboardList} title="Visit Details">
            <div className="space-y-4">
              <Field id="visit-reason" label="Reason for visit">
                <Input value={fields.reason} onChange={set("reason")} maxLength={200} readOnly={ro} placeholder={ro ? "" : "e.g. Annual check-up"} />
              </Field>
              <Field id="visit-notes" label="Notes">
                <Textarea value={fields.notes} onChange={set("notes")} maxLength={4000} rows={4} readOnly={ro} placeholder={ro ? "" : "Exam findings, owner comments"} />
              </Field>
              <Field id="visit-diagnosis" label="Diagnosis">
                <Textarea value={fields.diagnosis} onChange={set("diagnosis")} maxLength={1000} rows={3} readOnly={ro} />
              </Field>
            </div>
          </Card>

          <Card icon={Syringe} title="Vaccines & Tests Given">
            {groups.length === 0 ? (
              <p className="text-sm text-muted">No vaccines or tests are set up for {pet.species}s. An admin can add them under Care schedules.</p>
            ) : (
              <div className="space-y-5">
                {groups.map((g) => (
                  <fieldset key={g.key}>
                    <legend className="mb-2 text-xs font-medium uppercase tracking-[0.06em] text-muted">{g.title}</legend>
                    <ul className="divide-y divide-line rounded-[18px] border border-line">
                      {g.items.map((item) => (
                        <CareRow
                          key={item.id}
                          item={item}
                          due={record.due.find((d) => d.item.id === item.id) ?? null}
                          givenRow={given.find((r) => r.item_id === item.id) ?? null}
                          ticked={give.has(item.id)}
                          removing={(id) => remove.has(id)}
                          readOnly={ro}
                          onTick={() => toggle(setGive, item.id)}
                          onUndo={(id) => toggle(setRemove, id)}
                        />
                      ))}
                    </ul>
                  </fieldset>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* Actions */}
        {canEdit ? (
          <Card className="lg:sticky lg:top-6 lg:col-start-2 lg:row-start-2 lg:self-start">
            <div className="flex flex-col gap-2">
              <Button onClick={() => submit(false)} disabled={busy !== null || !dirty}>
                {busy === "save" ? "Saving…" : "Save"}
              </Button>
              {visit.stage !== "done" ? (
                <Button variant="secondary" onClick={() => submit(true)} disabled={busy !== null}>
                  <CheckCircle2 aria-hidden="true" />
                  {busy === "done" ? "Saving…" : "Mark as done"}
                </Button>
              ) : null}
            </div>
            <p aria-live="polite" className={cn("mt-3 min-h-5 text-[13px]", error ? "text-bad" : dirty ? "text-warn-ink" : "text-muted")}>
              {error ? error : dirty ? "Unsaved changes" : savedAt ? (
                <span className="inline-flex items-center gap-1 text-ok"><Check aria-hidden="true" size={14} />Saved at {fmtTime(savedAt)}</span>
              ) : visit.stage === "done" ? "This visit is done. You can still correct it." : "All changes saved"}
            </p>
          </Card>
        ) : null}
      </div>
    </div>
  );
}

function CareRow({
  item, due, givenRow, ticked, removing, readOnly, onTick, onUndo,
}: {
  item: CareItem;
  due: VisitRecord["due"][number] | null;
  givenRow: GivenRow | null;
  ticked: boolean;
  removing: (id: number) => boolean;
  readOnly: boolean;
  onTick: () => void;
  onUndo: (careRecordId: number) => void;
}) {
  const interval = item.interval_days > 0 ? intervalText(item.interval_days) : null;

  if (givenRow) {
    const undone = removing(givenRow.id);
    return (
      <li className={cn("flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3.5 py-3", undone && "bg-surface")}>
        <span className={cn("grid size-5 shrink-0 place-items-center rounded-full", undone ? "border border-line" : "border border-ok/40 bg-ok/15 text-ok")}>
          {undone ? null : <Check aria-hidden="true" size={13} strokeWidth={2.5} />}
        </span>
        <div className="min-w-0 flex-1">
          <p className={cn("text-sm font-medium text-ink", undone && "text-muted line-through")}>{item.name}</p>
          <p className="text-xs text-muted">
            {undone ? (
              "Will be removed when you save"
            ) : (
              <>
                Given at <span data-num className="tabular-nums">{fmtTime(givenRow.given_at)}</span>
                {givenRow.given_by_name ? ` by ${givenRow.given_by_name}` : ""} · next due{" "}
                <span data-num className="tabular-nums">{fmtDate(givenRow.next_due_at)}</span>
              </>
            )}
          </p>
        </div>
        {undone ? <Chip tone="warn">Removing</Chip> : <Chip tone="ok">Given this visit</Chip>}
        {readOnly ? null : (
          <Button size="sm" variant="ghost" onClick={() => onUndo(givenRow.id)} aria-label={undone ? `Keep ${item.name}` : `Undo ${item.name}`}>
            <Undo2 aria-hidden="true" />
            {undone ? "Keep" : "Undo"}
          </Button>
        )}
      </li>
    );
  }

  const id = `care-${item.id}`;
  return (
    <li className={cn("px-3.5 py-3", ticked && "bg-mint/50")}>
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1.5">
        <input
          id={id}
          type="checkbox"
          checked={ticked}
          onChange={onTick}
          disabled={readOnly}
          className="mt-0.5 size-4 shrink-0 cursor-pointer accent-accent disabled:cursor-default"
        />
        <label htmlFor={id} className={cn("min-w-0 flex-1", !readOnly && "cursor-pointer")}>
          <span className="block text-sm font-medium text-ink">{item.name}</span>
          <span className="block text-xs text-muted">
            {interval ?? "Schedule off"}
            {due?.next_due_at ? (
              <> · due <span data-num className="tabular-nums">{fmtDate(due.next_due_at)}</span></>
            ) : due ? " · never given" : ""}
          </span>
          {ticked ? (
            <span className="mt-1 block text-xs font-medium text-mint-ink">
              New next due: <span data-num className="tabular-nums">{fmtDate(nextDueFromToday(item.interval_days))}</span>
            </span>
          ) : null}
        </label>
        {due ? <DueBadge status={due.status} /> : null}
      </div>
    </li>
  );
}

