"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRightLeft, CalendarDays, Check, CheckCircle2, CircleCheck, Clock, Filter, Link2, Nfc, RotateCcw, TriangleAlert, X } from "lucide-react";
import type { FlagRow } from "@/server/clinic";
import {
  Button,
  Card,
  Chip,
  cn,
  EmptyState,
  PageHeader,
  Pagination,
  PetAvatar,
  Select,
  fmtDate,
  fmtDateTime,
  fmtTime,
  kg,
  pctText,
  sendJson,
  useLiveRefresh,
  usePagination,
  type ChipTone,
} from "@/components/app";

type PetOption = { id: number; name: string; species: "cat" | "dog"; owner_name: string };
type Action = "confirm" | "reweigh" | "reassign" | "link" | "dismiss";

const HOW: Record<NonNullable<FlagRow["resolution"]>, { label: string; tone: ChipTone }> = {
  confirmed: { label: "Confirmed", tone: "ok" },
  reassigned: { label: "Reassigned", tone: "info" },
  reweighed: { label: "Re-weighed", tone: "idle" },
  linked: { label: "Linked", tone: "teal" },
  dismissed: { label: "Dismissed", tone: "idle" },
};

function FlagPet({ f }: { f: FlagRow }) {
  if (f.kind === "unknown_tag" && !f.pet_id) {
    return (
      <span className="inline-flex min-w-0 items-center gap-3.5">
        <span className="grid size-14 shrink-0 place-items-center rounded-[12px] border border-dashed border-line text-muted">
          <Nfc aria-hidden="true" size={17} strokeWidth={1.6} />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-medium text-ink">Unknown tag</span>
          <span data-num className="block truncate font-mono text-xs text-muted">{f.tag_uid}</span>
        </span>
      </span>
    );
  }
  return (
    <Link href={`/app/pets/${f.pet_id}`} className="inline-flex min-w-0 items-center gap-3.5 hover:text-accent">
      <PetAvatar petId={f.pet_id!} name={f.pet_name ?? "Pet"} species={f.species ?? "cat"} photoUpdatedAt={f.photo_updated_at} className="size-14 rounded-[12px]" />
      <span className="min-w-0">
        <span className="block truncate text-[16px] font-semibold text-ink">{f.pet_name ?? "Unknown pet"}</span>
        {f.kind === "unknown_tag" ? (
          <span data-num className="block truncate font-mono text-xs text-muted">{f.tag_uid}</span>
        ) : null}
      </span>
    </Link>
  );
}

/** % difference chip: big gains red, small gains amber, losses blue (big losses red). */
function PctChip({ pct }: { pct: number | null }) {
  if (pct === null) return <span className="text-muted">–</span>;
  const tone: ChipTone = Math.abs(pct) >= 20 ? "bad" : pct > 0 ? "warn" : "info";
  return (
    <Chip tone={tone} className="h-9 min-w-[84px] justify-center rounded-[12px] px-4 text-[15px] font-bold">
      <span data-num>{pctText(Math.round(pct))}</span>
    </Chip>
  );
}

function When({ iso }: { iso: string }) {
  return (
    <span className="inline-flex items-center gap-3 text-ink" title={fmtDateTime(iso)}>
      <Clock aria-hidden="true" size={20} strokeWidth={1.7} className="shrink-0 text-ink/80" />
      <span data-num suppressHydrationWarning className="leading-tight">
        <span className="block">{fmtDate(iso)}</span>
        <span className="block">{fmtTime(iso)}</span>
      </span>
    </span>
  );
}

function issueText(f: FlagRow) {
  if (f.kind === "unknown_tag") return "Unknown tag";
  if (f.pct === null) return "Weight check";
  const p = `(${pctText(Math.round(f.pct))})`;
  const big = Math.abs(f.pct) >= 20;
  return f.pct > 0 ? `Weight ${big ? "too high" : "slightly high"} ${p}` : `Weight ${big ? "too low" : "low"} ${p}`;
}

/** Review panel for one open flag: confirm, reassign, re-weigh, or link/dismiss an unknown tag. */
function FlagActions({ f, pets, onDone }: { f: FlagRow; pets: PetOption[]; onDone: (id: number) => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState<Action | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [picking, setPicking] = useState(f.kind === "unknown_tag");
  const [target, setTarget] = useState("");

  async function act(action: Action, petId?: number) {
    setBusy(action);
    setErr(null);
    try {
      await sendJson(`/api/flags/${f.id}`, petId ? { action, pet_id: petId } : { action });
      onDone(f.id);
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not update this flag.");
      setBusy(null);
    }
  }

  const choices = pets.filter((p) => p.id !== f.pet_id);
  const pickVerb = f.kind === "weight" ? "reassign" : "link";
  const selectId = `flag-${f.id}-pet`;

  return (
    <div className={cn("rounded-[16px] bg-surface px-4 py-3 transition-opacity duration-150", busy && "opacity-70")} aria-busy={busy ? true : undefined}>
      <p className="mb-2.5 text-sm text-muted">
        {f.kind === "weight"
          ? "The reading is held until someone checks it. Confirm keeps it, Reassign moves it to another pet, Re-weigh throws it away."
          : <>Scanned at the scale but not linked to any pet{f.device_id ? <> on <span className="text-ink">{f.device_id}</span></> : null}.</>}
      </p>
      <div className="flex flex-wrap items-end gap-2">
        {f.kind === "weight" ? (
          <>
            <Button size="sm" onClick={() => act("confirm")} disabled={busy !== null}>
              <Check aria-hidden="true" />
              {busy === "confirm" ? "Confirming…" : "Confirm"}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setPicking((v) => !v)} disabled={busy !== null} aria-expanded={picking}>
              <ArrowRightLeft aria-hidden="true" />
              Reassign
            </Button>
            <Button size="sm" variant="secondary" onClick={() => act("reweigh")} disabled={busy !== null}>
              <RotateCcw aria-hidden="true" />
              {busy === "reweigh" ? "Discarding…" : "Re-weigh"}
            </Button>
          </>
        ) : null}

        {picking ? (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (target) void act(pickVerb, Number(target));
            }}
          >
            <label htmlFor={selectId} className="sr-only">
              {f.kind === "weight" ? "Move this reading to" : "Link this tag to"}
            </label>
            <Select id={selectId} value={target} onChange={(e) => setTarget(e.target.value)} disabled={busy !== null} className="h-8 min-w-48 text-[13px]">
              <option value="">{f.kind === "weight" ? "Move reading to…" : "Choose a pet…"}</option>
              {choices.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.species === "cat" ? "cat" : "dog"}, {p.owner_name})
                </option>
              ))}
            </Select>
            <Button size="sm" type="submit" variant={f.kind === "weight" ? "secondary" : "primary"} disabled={!target || busy !== null}>
              {f.kind === "weight" ? <ArrowRightLeft aria-hidden="true" /> : <Link2 aria-hidden="true" />}
              {busy === pickVerb ? "Saving…" : f.kind === "weight" ? "Move" : "Link to pet"}
            </Button>
          </form>
        ) : null}

        {f.kind === "unknown_tag" ? (
          <Button size="sm" variant="ghost" onClick={() => act("dismiss")} disabled={busy !== null}>
            <X aria-hidden="true" />
            {busy === "dismiss" ? "Dismissing…" : "Dismiss"}
          </Button>
        ) : null}
      </div>
      {err ? <p role="alert" className="mt-2 text-xs text-bad">{err}</p> : null}
    </div>
  );
}

const reviewBtn =
  "inline-flex h-10 min-w-[120px] items-center justify-center rounded-full border-2 border-accent px-5 text-[15px] font-semibold text-accent transition-colors duration-150 hover:bg-mint";

type KindFilter = "all" | FlagRow["kind"];

export function FlagsClient({ open, resolved, pets }: { open: FlagRow[]; resolved: FlagRow[]; pets: PetOption[] }) {
  useLiveRefresh(["flags"]);
  const [gone, setGone] = useState<Set<number>>(() => new Set());
  const [reviewing, setReviewing] = useState<number | null>(null);
  const [kind, setKind] = useState<KindFilter>("all");
  const openAll = open.filter((f) => !gone.has(f.id));
  const openShown = kind === "all" ? openAll : openAll.filter((f) => f.kind === kind);
  const pager = usePagination(resolved, 10);
  const done = (id: number) => {
    setGone((s) => new Set(s).add(id));
    setReviewing(null);
  };
  const toggle = (id: number) => setReviewing((r) => (r === id ? null : id));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Flags" description="Monitor and manage weight and care alerts" className="mb-0" />

      <Card
        padded={false}
        icon={TriangleAlert}
        iconClassName="text-bad"
        title="Open Flags"
        count={openAll.length}
        countTone={openAll.length ? "bad" : "idle"}
        actions={
          <div className="relative">
            <label htmlFor="flag-kind" className="sr-only">Flag type</label>
            <Select id="flag-kind" value={kind} onChange={(e) => setKind(e.target.value as KindFilter)} className="h-11 min-w-[170px] rounded-[12px] !pl-11 text-[15px]">
              <option value="all">All Types</option>
              <option value="weight">Weight</option>
              <option value="unknown_tag">Unknown tag</option>
            </Select>
            <Filter aria-hidden="true" size={18} strokeWidth={1.7} className="pointer-events-none absolute left-4 top-1/2 z-10 -translate-y-1/2 text-ink/80" />
          </div>
        }
      >
        {openShown.length === 0 ? (
          <EmptyState icon={CheckCircle2} title={openAll.length ? "No open flags of this type." : "No open flags."}>
            Readings that differ from the last visit by more than 20%, and unknown tags, show up here.
          </EmptyState>
        ) : (
          <>
            <div className="hidden px-3 pb-3 md:block">
              <table className="w-full text-[15px]">
                <caption className="sr-only">Open flags</caption>
                <thead>
                  <tr className="text-center">
                    <th scope="col" className="rounded-l-[14px] px-4 py-3.5 text-left">Pet</th>
                    <th scope="col" className="px-4 py-3.5">Reading</th>
                    <th scope="col" className="px-4 py-3.5">Expected Weight</th>
                    <th scope="col" className="px-4 py-3.5">% Difference</th>
                    <th scope="col" className="px-4 py-3.5">Time</th>
                    <th scope="col" className="rounded-r-[14px] px-4 py-3.5">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {openShown.map((f) => (
                    <Fragment key={f.id}>
                      <tr className="border-b border-line">
                        <td className="px-4 py-3"><FlagPet f={f} /></td>
                        <td data-num className="px-4 py-3 text-center text-ink">{kg(f.reading_kg)}</td>
                        <td data-num className="px-4 py-3 text-center text-ink">{kg(f.expected_kg)}</td>
                        <td className="px-4 py-3 text-center">
                          {f.kind === "weight" ? <PctChip pct={f.pct} /> : <Chip tone="idle">Unknown tag</Chip>}
                        </td>
                        <td className="px-4 py-3"><div className="flex justify-center"><When iso={f.created_at} /></div></td>
                        <td className="px-4 py-3 text-center">
                          <button type="button" className={reviewBtn} aria-expanded={reviewing === f.id} onClick={() => toggle(f.id)}>
                            {reviewing === f.id ? "Close" : "Review"}
                          </button>
                        </td>
                      </tr>
                      {reviewing === f.id ? (
                        <tr className="border-b border-line">
                          <td colSpan={6} className="px-4 pb-4 pt-1">
                            <FlagActions f={f} pets={pets} onDone={done} />
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-line border-t border-line md:hidden">
              {openShown.map((f) => (
                <li key={f.id} className="space-y-3 px-4 py-4">
                  <div className="flex items-center justify-between gap-3">
                    <FlagPet f={f} />
                    {f.kind === "weight" ? <PctChip pct={f.pct} /> : <Chip tone="idle">Unknown tag</Chip>}
                  </div>
                  {f.kind === "weight" ? (
                    <p data-num className="text-sm text-ink">
                      {kg(f.reading_kg)} <span className="text-muted">vs expected {kg(f.expected_kg)}</span>
                    </p>
                  ) : null}
                  <div className="flex items-center justify-between gap-3">
                    <When iso={f.created_at} />
                    <button type="button" className={reviewBtn} aria-expanded={reviewing === f.id} onClick={() => toggle(f.id)}>
                      {reviewing === f.id ? "Close" : "Review"}
                    </button>
                  </div>
                  {reviewing === f.id ? <FlagActions f={f} pets={pets} onDone={done} /> : null}
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <Card padded={false} icon={CircleCheck} iconClassName="text-ok" title="Resolved Flags" count={resolved.length}>
        {resolved.length === 0 ? (
          <EmptyState icon={CheckCircle2} title="No resolved flags yet." />
        ) : (
          <>
            <div className="hidden px-3 pb-3 md:block">
              <table className="w-full text-[15px]">
                <caption className="sr-only">Resolved flags</caption>
                <thead>
                  <tr className="text-left">
                    <th scope="col" className="rounded-l-[14px] px-4 py-3">Pet</th>
                    <th scope="col" className="px-4 py-3">Issue</th>
                    <th scope="col" className="px-4 py-3">Resolved By</th>
                    <th scope="col" className="px-4 py-3">How</th>
                    <th scope="col" className="rounded-r-[14px] px-4 py-3">Resolved At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {pager.pageItems.map((f) => (
                    <tr key={f.id}>
                      <td className="px-4 py-2.5"><FlagPet f={f} /></td>
                      <td data-num className="px-4 py-2.5 text-ink">
                        {issueText(f)}
                        {f.resolution_note ? <span className="block text-xs text-muted">{f.resolution_note}</span> : null}
                      </td>
                      <td className="px-4 py-2.5 text-ink">{f.resolved_by_name ?? "—"}</td>
                      <td className="px-4 py-2.5">
                        {f.resolution ? <Chip tone={HOW[f.resolution].tone} className="h-8 min-w-[118px] justify-center px-4 text-[14px]">{HOW[f.resolution].label}</Chip> : "—"}
                      </td>
                      <td data-num className="px-4 py-2.5 text-ink">
                        {f.resolved_at ? (
                          <span className="inline-flex items-center gap-3">
                            <CalendarDays aria-hidden="true" size={19} strokeWidth={1.7} className="text-ink/80" />
                            {fmtDateTime(f.resolved_at)}
                          </span>
                        ) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-line border-t border-line md:hidden">
              {pager.pageItems.map((f) => (
                <li key={f.id} className="space-y-2 px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <FlagPet f={f} />
                    {f.resolution ? <Chip tone={HOW[f.resolution].tone}>{HOW[f.resolution].label}</Chip> : null}
                  </div>
                  <p data-num className="text-sm text-ink">{issueText(f)}</p>
                  {f.resolution_note ? <p className="text-xs text-muted">{f.resolution_note}</p> : null}
                  <p data-num className="text-xs text-muted">
                    {f.resolved_by_name ?? "Unknown"} · {f.resolved_at ? fmtDateTime(f.resolved_at) : "—"}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
      <Pagination page={pager.page} pageCount={pager.pageCount} onChange={pager.setPage} label="resolved flags" />
    </div>
  );
}
