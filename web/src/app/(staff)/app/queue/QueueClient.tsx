"use client";

import { useEffect, useMemo, useState, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, ChevronLeft, ChevronRight, Clock, ListOrdered, OctagonAlert, RotateCcw } from "lucide-react";
import {
  Button,
  buttonClass,
  Card,
  Chip,
  cn,
  DueSummaryBadge,
  EmptyState,
  fmtTime,
  Num,
  PageHeader,
  PetAvatar,
  StageBadge,
  STAGE_LABEL,
  WeightBadge,
  sendJson,
  useLiveRefresh,
  type Stage,
} from "@/components/app";
import type { QueueRow } from "@/server/clinic";

type Filter = "all" | Stage;

const PILL: Record<Filter, string> = {
  all: "bg-panel text-ink border border-line",
  waiting: "bg-warn/20 text-warn-ink",
  in_consult: "bg-info/12 text-info",
  done: "bg-surface text-muted",
};

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "waiting", label: STAGE_LABEL.waiting },
  { key: "in_consult", label: STAGE_LABEL.in_consult },
  { key: "done", label: STAGE_LABEL.done },
];

/** YYYY-MM-DD plus n days, calendar-safe (UTC arithmetic on a date-only string). */
function shiftDate(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function dayLabel(date: string, today: string) {
  const d = new Date(`${date}T12:00:00`);
  const text = d.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
  if (date === today) return `Today, ${text}`;
  if (date === shiftDate(today, -1)) return `Yesterday, ${text}`;
  return text;
}

const stop = (e: MouseEvent) => e.stopPropagation();

export function QueueClient({ rows, date, today }: { rows: QueueRow[]; date: string; today: string }) {
  const router = useRouter();
  useLiveRefresh(["queue", "flags", "care"]);

  // Optimistic stage changes; a refresh from the server replaces them.
  const [pending, setPending] = useState<Record<number, Stage>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  useEffect(() => setPending({}), [rows]);

  const list = useMemo(() => rows.map((r) => (pending[r.visit_id] ? { ...r, stage: pending[r.visit_id] } : r)), [rows, pending]);
  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: list.length, waiting: 0, in_consult: 0, done: 0 };
    for (const r of list) c[r.stage]++;
    return c;
  }, [list]);
  const shown = filter === "all" ? list : list.filter((r) => r.stage === filter);

  const changeStage = async (row: QueueRow, stage: Stage) => {
    setBusy(row.visit_id);
    setError(null);
    setPending((p) => ({ ...p, [row.visit_id]: stage }));
    try {
      await sendJson(`/api/visits/${row.visit_id}/stage`, { stage });
      router.refresh();
    } catch (e) {
      setPending((p) => {
        const next = { ...p };
        delete next[row.visit_id];
        return next;
      });
      setError(`Could not update ${row.pet_name}: ${(e as Error).message}`);
    } finally {
      setBusy(null);
    }
  };

  const go = (date: string) => router.push(date === today ? "/app/queue" : `/app/queue?date=${date}`);
  const open = (r: QueueRow) => router.push(`/app/visits/${r.visit_id}`);

  return (
    <div>
      <PageHeader
        title="Vet Queue"
        description={
          <>
            {date === today ? "Today\u2019s pets for consultation" : "Pets seen on this day"}
            <span className="mt-0.5 block text-sm text-muted">{dayLabel(date, today)}</span>
          </>
        }
      />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => {
            const active = filter === f.key;
            return (
              <button
                key={f.key}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(f.key)}
                className={cn(
                  "inline-flex h-11 items-center rounded-[14px] px-5 text-[15px] font-semibold transition-colors duration-150",
                  active ? "bg-accent text-accent-ink" : `${PILL[f.key]} hover:opacity-85`,
                )}
              >
                {f.label} <span data-num className="ml-1 tabular-nums">({counts[f.key]})</span>
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="secondary" size="md" aria-label="Previous day" onClick={() => go(shiftDate(date, -1))}>
            <ChevronLeft aria-hidden="true" />
          </Button>
          <label className="sr-only" htmlFor="queue-date">Queue date</label>
          <input
            id="queue-date"
            type="date"
            value={date}
            max={today}
            onChange={(e) => e.target.value && go(e.target.value)}
            className="h-9 rounded-full border border-line bg-panel px-3 text-sm text-ink tabular-nums hover:border-muted/40"
          />
          <Button variant="secondary" size="md" aria-label="Next day" disabled={date >= today} onClick={() => go(shiftDate(date, 1))}>
            <ChevronRight aria-hidden="true" />
          </Button>
          {date !== today ? (
            <Link href="/app/queue" className={buttonClass({ variant: "ghost", size: "md" })}>Today</Link>
          ) : null}
        </div>
      </div>

      {error ? (
        <p role="alert" className="mb-4 rounded-[18px] border border-bad/30 bg-bad/10 px-4 py-2.5 text-sm text-bad">{error}</p>
      ) : null}

      <Card padded={false}>
        {list.length === 0 ? (
          <EmptyState icon={ListOrdered} title={date === today ? "Nobody in the queue yet" : "No visits on this day"}>
            {date === today ? "Pets appear here as soon as their tag is scanned on the scale." : "Pick another day, or go back to today."}
          </EmptyState>
        ) : shown.length === 0 ? (
          <EmptyState icon={ListOrdered} title={`No pets marked ${STAGE_LABEL[filter as Stage].toLowerCase()}`}>
            <button type="button" className="text-accent underline-offset-2 hover:underline" onClick={() => setFilter("all")}>Show all pets</button>
          </EmptyState>
        ) : (
          <>
            {/* Desktop: table, whole row opens the visit record. */}
            <div className="hidden p-3 md:block">
            <table className="w-full text-[15px]">
              <caption className="sr-only">Vet queue</caption>
              <thead>
                <tr className="text-left">
                  <th scope="col" className="w-16 rounded-l-[14px] py-3.5 pl-5 pr-2">#</th>
                  <th scope="col" className="px-3 py-3.5">Pet</th>
                  <th scope="col" className="px-3 py-3.5">Intake Time</th>
                  <th scope="col" className="px-3 py-3.5">Weight</th>
                  <th scope="col" className="px-3 py-3.5">Flag</th>
                  <th scope="col" className="px-3 py-3.5">Due</th>
                  <th scope="col" className="py-3.5 pl-3 pr-2">Status</th>
                  <th scope="col" className="w-10 rounded-r-[14px] py-3.5 pr-3"><span className="sr-only">Open</span></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr
                    key={r.visit_id}
                    onClick={() => open(r)}
                    className={cn(
                      "cursor-pointer border-b border-line transition-colors duration-150 last:border-b-0 hover:bg-surface",
                      r.stage === "done" && "text-muted",
                    )}
                  >
                    <td className="py-3 pl-5 pr-2 align-middle">
                      <QueueNo n={r.queue_no} />
                    </td>
                    <td className="px-3 py-3 align-middle">
                      <PetCell r={r} />
                    </td>
                    <td className="px-3 py-3 align-middle">
                      <span className="inline-flex items-center gap-2.5 whitespace-nowrap">
                        <Clock aria-hidden="true" size={20} strokeWidth={1.7} className="text-ink/80" />
                        <span data-num className="tabular-nums">{fmtTime(r.opened_at)}</span>
                      </span>
                    </td>
                    <td className="px-3 py-3 align-middle">
                      {r.weight_kg === null ? <span className="text-muted">Not weighed</span> : <Num value={r.weight_kg} unit="kg" className="text-[17px] font-bold text-ink" />}
                    </td>
                    <td className="px-3 py-3 align-middle">
                      <FlagCell r={r} />
                    </td>
                    <td className="px-3 py-3 align-middle">
                      <DueSummaryBadge due={r.due} />
                      {!r.due.label ? <Chip tone="idle" icon={CalendarDays}>Nothing due</Chip> : null}
                    </td>
                    <td className="py-3 pl-3 pr-2 align-middle">
                      <StageCell r={r} busy={busy === r.visit_id} onChange={(s) => changeStage(r, s)} />
                    </td>
                    <td className="py-3 pr-3 align-middle">
                      <ChevronRight aria-hidden="true" size={22} strokeWidth={2} className="text-ink" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>

            {/* Mobile: card list. */}
            <ul className="divide-y divide-line md:hidden">
              {shown.map((r) => (
                <li key={r.visit_id} onClick={() => open(r)} className="cursor-pointer px-4 py-3.5">
                  <div className="flex items-center gap-3">
                    <QueueNo n={r.queue_no} />
                    <div className="min-w-0 flex-1">
                      <PetCell r={r} />
                    </div>
                    <div className="text-right">
                      {r.weight_kg === null ? <span className="text-xs text-muted">Not weighed</span> : <Num value={r.weight_kg} unit="kg" className="font-medium" />}
                      <p data-num className="text-xs tabular-nums text-muted">{fmtTime(r.opened_at)}</p>
                    </div>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5 pl-11">
                    <FlagCell r={r} />
                    <DueSummaryBadge due={r.due} />
                  </div>
                  <div className="mt-2.5 pl-11">
                    <StageCell r={r} busy={busy === r.visit_id} onChange={(s) => changeStage(r, s)} />
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </div>
  );
}

function QueueNo({ n }: { n: number | null }) {
  return (
    <span data-num aria-label={n === null ? undefined : `Queue number ${n}`} className="inline-block w-10 text-[19px] font-bold leading-none tabular-nums text-ink">
      {n === null ? "–" : String(n).padStart(3, "0")}
    </span>
  );
}

function PetCell({ r }: { r: QueueRow }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <PetAvatar petId={r.pet_id} name={r.pet_name} species={r.species} photoUpdatedAt={r.photo_updated_at} className="size-14 rounded-[14px]" />
      <div className="min-w-0">
        <Link href={`/app/visits/${r.visit_id}`} onClick={stop} className="block truncate text-[18px] font-bold text-ink hover:underline underline-offset-2">
          {r.pet_name}
        </Link>
        <p className="truncate text-sm capitalize text-ink/75">
          {r.species}{r.breed ? ` \u2022 ${r.breed}` : ""}
        </p>
      </div>
    </div>
  );
}

function FlagCell({ r }: { r: QueueRow }) {
  if (!r.weight_status && !r.held) return <span className="text-xs text-muted">–</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <WeightBadge status={r.weight_status} pct={r.pct} />
      {r.held ? (
        <Link href="/app/flags" onClick={stop} className="rounded-full" title="Reading held until someone checks it on the Flags page">
          <Chip tone="bad" icon={OctagonAlert} className="hover:bg-bad/20">Held · review</Chip>
        </Link>
      ) : null}
    </span>
  );
}

function StageCell({ r, busy, onChange }: { r: QueueRow; busy: boolean; onChange: (s: Stage) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2" onClick={stop}>
      <StageBadge stage={r.stage} />
      {r.stage === "waiting" ? (
        <Button size="sm" disabled={busy} onClick={() => onChange("in_consult")}>Start consult</Button>
      ) : r.stage === "in_consult" ? (
        <>
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => onChange("done")}>Done</Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => onChange("waiting")} aria-label={`Move ${r.pet_name} back to waiting`} title="Back to waiting">
            <RotateCcw aria-hidden="true" />
          </Button>
        </>
      ) : (
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => onChange("in_consult")}>Reopen</Button>
      )}
    </div>
  );
}
