"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleCheck, CircleDot, ClipboardList, Scale } from "lucide-react";
import type { VisitListRow } from "@/server/queries";
import { cn, EmptyState, PageHeader, Pagination, SpeciesIcon, usePagination } from "@/components/app";

/** Local HH:MM and YYYY-MM-DD from a stored ISO timestamp. */
function when(iso: string) {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return {
    time: `${p(d.getHours())}:${p(d.getMinutes())}`,
    date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`,
  };
}

function Segmented({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (v: "today" | "all") => void;
  options: { value: "today" | "all"; label: string; count: number }[];
}) {
  return (
    <div role="group" aria-label="Visits shown" className="glass inline-flex rounded-full p-1">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "glass-press flex h-9 items-center gap-2 rounded-full px-4 text-sm",
              active ? "bg-ink font-medium text-bg" : "text-ink hover:bg-ink/5",
            )}
          >
            {o.label}
            <span
              data-num
              className={cn(
                "grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px]",
                active ? "bg-bg/20 text-bg" : "bg-ink/8 text-muted",
              )}
            >
              {o.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Ticket({
  v,
  closing,
  onClose,
}: {
  v: VisitListRow;
  closing: boolean;
  onClose: (id: number) => void;
}) {
  const open = v.status === "open";
  const t = when(v.opened_at);
  return (
    <li
      aria-label={`Visit ${v.id}, ${v.pet_name}, ${open ? "open" : "closed"}`}
      className={cn(
        "relative grid grid-cols-[64px_minmax(0,1fr)] rounded-[26px] border transition-colors duration-150 md:grid-cols-[96px_minmax(0,1fr)]",
        open ? "border-line bg-panel hover:border-ink/25" : "border-line bg-panel/60 hover:border-ink/20 hover:bg-panel",
      )}
    >
      {/* Stub */}
      <div
        className={cn(
          "flex flex-col items-center justify-center gap-1 rounded-l-[25px] py-4",
          open ? "bg-accent text-accent-ink" : "bg-surface text-muted",
        )}
      >
        <span className="text-[10px] uppercase tracking-[0.12em] opacity-80">Visit</span>
        <span data-num className="text-[22px] font-light leading-none tracking-[-0.02em] md:text-[28px]">
          #{v.id}
        </span>
      </div>

      {/* Perforation: dashed rule with punched notches top and bottom */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-3 left-[64px] border-l border-dashed border-line md:left-[96px]" />
      <span aria-hidden="true" className="absolute -top-px left-[64px] size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-b border-line bg-bg md:left-[96px]" />
      <span aria-hidden="true" className="absolute -bottom-px left-[64px] size-4 -translate-x-1/2 translate-y-1/2 rounded-full border-t border-line bg-bg md:left-[96px]" />

      {/* Body */}
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 px-4 py-3.5 md:grid-cols-[minmax(0,1.6fr)_110px_110px_110px_128px] md:px-6 md:py-4">
        {/* Pet */}
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={cn(
              "hidden size-10 shrink-0 place-items-center rounded-full border sm:grid",
              open ? "border-accent/40 text-accent" : "border-line text-muted",
            )}
          >
            <SpeciesIcon species={v.species} />
          </span>
          <div className="min-w-0">
            <Link
              href={`/app/pets/${v.pet_id}`}
              className={cn("block truncate text-[17px] font-medium tracking-[-0.01em] hover:text-accent", open ? "text-ink" : "text-muted")}
            >
              {v.pet_name}
            </Link>
            <p className="truncate text-xs text-muted">{v.reason || "Intake check"}</p>
          </div>
        </div>

        {/* Status (top-right on mobile) */}
        <div className="justify-self-end md:order-3 md:justify-self-start">
          <span
            className={cn(
              "inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-xs font-medium",
              open ? "border-accent/30 text-accent" : "border-line text-muted",
            )}
          >
            <span className={cn("size-1.5 rounded-full", open ? "bg-accent" : "border border-muted")} />
            {open ? "Open" : "Closed"}
          </span>
        </div>

        {/* Weights */}
        <p className="flex items-baseline gap-1.5 md:order-2">
          <span data-num className={cn("text-[28px] font-light leading-none tracking-[-0.03em] md:text-[34px]", open ? "text-ink" : "text-muted")}>
            {v.measurement_count}
          </span>
          <span className="text-xs text-muted">{v.measurement_count === 1 ? "weight" : "weights"}</span>
        </p>

        {/* Opened */}
        <p className="hidden md:order-4 md:block">
          <span data-num suppressHydrationWarning className={cn("block text-[22px] font-light leading-none", open ? "text-ink" : "text-muted")}>
            {t.time}
          </span>
          <span data-num suppressHydrationWarning className="mt-1 block text-[11px] text-muted">
            {t.date}
          </span>
        </p>

        {/* Action (bottom-right on mobile, with the time) */}
        <div className="flex items-center justify-end gap-3 md:order-5">
          <span data-num suppressHydrationWarning className="text-xs text-muted md:hidden">
            {t.time}
          </span>
          {open ? (
            <button
              type="button"
              disabled={closing}
              onClick={() => onClose(v.id)}
              className="h-9 rounded-full bg-ink px-4 text-[13px] font-medium text-bg transition-colors duration-150 hover:bg-accent disabled:opacity-50"
            >
              {closing ? "Closing..." : "Close visit"}
            </button>
          ) : (
            <span className="text-xs text-muted">Done</span>
          )}
        </div>
      </div>
    </li>
  );
}

export function VisitsClient({
  today,
  dayLabel,
  todayVisits,
  allVisits,
}: {
  today: string;
  /** Shown instead of "Today" when a past or future day is selected. */
  dayLabel?: string;
  todayVisits: VisitListRow[];
  allVisits: VisitListRow[];
}) {
  const router = useRouter();
  const [scope, setScope] = useState<"today" | "all">("today");
  const [closingId, setClosingId] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const rows = scope === "today" ? todayVisits : allVisits;
  const pager = usePagination(rows, 10);
  const openCount = rows.filter((r) => r.status === "open").length;
  const weightCount = rows.reduce((n, r) => n + r.measurement_count, 0);
  const summary = [
    { label: scope === "today" ? (dayLabel ?? "Today") : "All visits", value: rows.length, icon: ClipboardList, strong: true },
    { label: "Open", value: openCount, icon: CircleDot, strong: false },
    { label: "Closed", value: rows.length - openCount, icon: CircleCheck, strong: false },
    { label: "Weights saved", value: weightCount, icon: Scale, strong: false },
  ];

  const handleClose = async (id: number) => {
    setClosingId(id);
    setErr(null);
    try {
      const res = await fetch(`/api/visits/${id}/close`, { method: "POST" });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setErr(body.error ?? "Failed to close visit.");
      } else {
        router.refresh();
      }
    } catch {
      setErr("Network error while closing visit.");
    } finally {
      setClosingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Visits"
        description={`Clinic intake queue (${today}). Closing a visit prevents further scale saves to it.`}
        actions={
          <Segmented
            value={scope}
            onChange={setScope}
            options={[
              { value: "today", label: dayLabel ?? "Today", count: todayVisits.length },
              { value: "all", label: "All", count: allVisits.length },
            ]}
          />
        }
      />

      {err ? (
        <p role="alert" className="rounded-full border border-bad/30 px-4 py-2 text-sm text-bad">
          {err}
        </p>
      ) : null}

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {summary.map(({ label, value, icon: Icon, strong }) => (
          <div
            key={label}
            className={cn(
              "flex items-center justify-between gap-3 rounded-[26px] border px-5 py-4",
              strong ? "border-ink bg-ink text-bg" : "border-line bg-panel text-ink",
            )}
          >
            <div>
              <dt className={cn("text-xs", strong ? "text-bg/70" : "text-muted")}>{label}</dt>
              <dd data-num className="mt-1 text-[36px] font-light leading-none tracking-[-0.03em]">
                {value}
              </dd>
            </div>
            <span
              aria-hidden="true"
              className={cn("grid size-10 place-items-center rounded-full border", strong ? "border-bg/30" : "border-line")}
            >
              <Icon size={17} strokeWidth={1.5} />
            </span>
          </div>
        ))}
      </dl>

      {rows.length === 0 ? (
        <div className="rounded-[26px] border border-dashed border-line bg-panel p-8">
          <EmptyState icon={ClipboardList} title="No visits for this view.">
            Scan a pet&apos;s tag at the scale station and the visit appears here.
          </EmptyState>
        </div>
      ) : (
        <section aria-label="Clinic visits">

          <ol className="flex flex-col gap-3">
            {pager.pageItems.map((v) => (
              <Ticket key={v.id} v={v} closing={closingId === v.id} onClose={handleClose} />
            ))}
          </ol>
          <Pagination page={pager.page} pageCount={pager.pageCount} onChange={pager.setPage} label="visits" className="mt-4" />
        </section>
      )}
    </div>
  );
}
