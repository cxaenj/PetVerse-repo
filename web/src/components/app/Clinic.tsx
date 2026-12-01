/** Clinic badges and formatters. Server-safe (no hooks), so server and client components can both use them. */
import type { ReactNode } from "react";
import { AlertTriangle, CalendarDays, CheckCircle2, Clock, OctagonAlert, Stethoscope, type LucideIcon } from "lucide-react";
import { cn } from "./cn";

/* ---------- formatting ---------- */

export const kg = (n: number | null | undefined, digits = 2) => (n == null ? "–" : `${n.toFixed(digits)} kg`);
export const pctText = (p: number) => `${p > 0 ? "+" : ""}${Number.isInteger(p) ? p : p.toFixed(1)}%`;

export function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}
export function fmtDate(iso: string, withYear = true) {
  return new Date(iso).toLocaleDateString([], { month: "short", day: "numeric", ...(withYear ? { year: "numeric" } : {}) });
}
export function fmtDateTime(iso: string) {
  return `${fmtDate(iso)}, ${fmtTime(iso)}`;
}
/** "4 s ago", "3 min ago", "2 h ago", else the date. */
export function timeAgo(iso: string | number, now = Date.now()) {
  const s = Math.max(0, Math.round((now - (typeof iso === "number" ? iso : Date.parse(iso))) / 1000));
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  return fmtDate(new Date(typeof iso === "number" ? iso : Date.parse(iso)).toISOString());
}
/** "in 5 days", "today", "12 days ago". */
export function dueIn(iso: string, now = Date.now()) {
  const d = Math.round((Date.parse(iso) - now) / 86_400_000);
  if (d === 0) return "today";
  return d > 0 ? `in ${d} ${d === 1 ? "day" : "days"}` : `${-d} ${d === -1 ? "day" : "days"} ago`;
}
export function ageText(birth: string | null): string | null {
  if (!birth) return null;
  const b = new Date(birth);
  if (Number.isNaN(b.getTime())) return null;
  const now = new Date();
  let months = (now.getFullYear() - b.getFullYear()) * 12 + now.getMonth() - b.getMonth();
  if (now.getDate() < b.getDate()) months--;
  if (months < 0) return null;
  if (months < 12) return `${months} mo`;
  const y = Math.floor(months / 12);
  return `${y} ${y === 1 ? "yr" : "yrs"}`;
}

/* ---------- chips ---------- */

export type ChipTone = "ok" | "warn" | "bad" | "info" | "teal" | "idle";

const CHIP: Record<ChipTone, string> = {
  ok: "bg-ok/14 text-ok",
  warn: "bg-warn/20 text-warn-ink",
  bad: "bg-bad/12 text-bad",
  info: "bg-info/12 text-info",
  teal: "bg-mint text-mint-ink",
  idle: "bg-surface text-muted",
};

/** Small rounded label. Always carries a word, never colour alone. */
export function Chip({ tone, icon: Icon, children, className }: { tone: ChipTone; icon?: LucideIcon; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13px] font-semibold", CHIP[tone], className)}>
      {Icon ? <Icon aria-hidden="true" size={13} strokeWidth={2} /> : null}
      {children}
    </span>
  );
}

export type WeightStatus = "first" | "normal" | "watch" | "flag";

/** Weight against the last visit: Normal, Weight watch (10%+), Flag (over 20%), First weigh-in. */
export function WeightBadge({ status, pct, className }: { status: WeightStatus | null; pct: number | null; className?: string }) {
  if (!status) return null;
  const p = pct === null ? "" : ` ${pctText(pct)}`;
  if (status === "flag") return <Chip tone="bad" icon={OctagonAlert} className={className}>Flag{p}</Chip>;
  if (status === "watch") return <Chip tone="warn" icon={AlertTriangle} className={className}>Weight watch{p}</Chip>;
  if (status === "first") return <Chip tone="idle" className={className}>First weigh-in</Chip>;
  return <Chip tone="ok" icon={CheckCircle2} className={className}>Normal{p}</Chip>;
}

export type DueStatus = "overdue" | "due_soon" | "up_to_date" | "none";

export const DUE_LABEL: Record<DueStatus, string> = { overdue: "Overdue", due_soon: "Due soon", up_to_date: "Up to date", none: "Not recorded" };

export function DueBadge({ status, children, className }: { status: DueStatus; children?: ReactNode; className?: string }) {
  const tone: ChipTone = status === "overdue" ? "bad" : status === "due_soon" ? "warn" : status === "up_to_date" ? "ok" : "idle";
  return <Chip tone={tone} className={className}>{children ?? DUE_LABEL[status]}</Chip>;
}

/** Queue summary badge, e.g. "Rabies overdue". Renders nothing when nothing is due. */
export function DueSummaryBadge({ due }: { due: { overdue: number; due_soon: number; label: string | null } }) {
  if (!due.label) return null;
  const extra = due.overdue + due.due_soon - 1;
  return (
    <Chip tone={due.overdue ? "bad" : "warn"} icon={CalendarDays}>
      {due.label}
      {extra > 0 ? ` +${extra}` : ""}
    </Chip>
  );
}

export type Stage = "waiting" | "in_consult" | "done";
export const STAGE_LABEL: Record<Stage, string> = { waiting: "Waiting", in_consult: "In consult", done: "Done" };

export function StageBadge({ stage }: { stage: Stage }) {
  if (stage === "in_consult") return <Chip tone="info" icon={Stethoscope}>In consult</Chip>;
  if (stage === "done") return <Chip tone="idle" icon={CheckCircle2}>Done</Chip>;
  return <Chip tone="warn" icon={Clock}>Waiting</Chip>;
}

