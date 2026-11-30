import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Cpu,
  Nfc,
  PawPrint,
  Scale,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { localDate } from "@/server/http";
import { getPublicMetrics, listDevices, listPets, listTags, listVisits } from "@/server/queries";
import { cn, SpeciesIcon } from "@/components/app";

export const dynamic = "force-dynamic";

const DAY = 86_400_000;
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function hhmm(iso: string) {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function greeting(h: number) {
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

/* ---------- small pieces ---------- */

function StatCard({
  href,
  icon: Icon,
  title,
  sub,
  value,
  unit,
  viz,
}: {
  href: string;
  icon: LucideIcon;
  title: string;
  sub: string;
  value: ReactNode;
  unit?: string;
  viz: ReactNode;
}) {
  return (
    <Link
      href={href}
      className="group flex min-h-[210px] flex-col rounded-[26px] border border-line bg-panel p-5 transition-colors duration-150 hover:border-ink/25"
    >
      <div className="flex items-start justify-between">
        <span className="grid size-10 place-items-center rounded-full border border-line text-ink">
          <Icon aria-hidden="true" size={17} strokeWidth={1.5} />
        </span>
        <span className="grid size-10 place-items-center rounded-full bg-ink text-bg transition-transform duration-200 group-hover:rotate-45">
          <ArrowUpRight aria-hidden="true" size={17} strokeWidth={1.8} />
        </span>
      </div>
      <p className="mt-4 text-[17px] font-medium tracking-[-0.01em] text-ink">{title}</p>
      <p className="text-xs text-muted">{sub}</p>
      <div className="mt-auto flex items-end justify-between gap-3 pt-4">
        <p className="flex items-baseline gap-1.5">
          <span data-num className="text-[40px] font-light leading-none tracking-[-0.03em] text-ink">
            {value}
          </span>
          {unit ? <span className="text-xs text-muted">{unit}</span> : null}
        </p>
        <div aria-hidden="true" className="text-ink">
          {viz}
        </div>
      </div>
    </Link>
  );
}

function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  const w = 96;
  const h = 34;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - 5 - (v / max) * (h - 10)}`).join(" ");
  const last = pts.split(" ").at(-1)!.split(",");
  return (
    <svg width={w + 10} height={h} viewBox={`-5 0 ${w + 10} ${h}`} fill="none">
      <polyline points={pts} stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r="3.5" fill="var(--color-panel)" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

/** Cats filled, dogs as rings. */
function SpeciesDots({ cats, dogs }: { cats: number; dogs: number }) {
  const cells = Array.from({ length: 21 }, (_, i) => (i < cats ? "cat" : i < cats + dogs ? "dog" : "none"));
  return (
    <div className="grid grid-cols-7 gap-1.5">
      {cells.map((c, i) => (
        <span
          key={i}
          className={cn(
            "size-[7px] rounded-full",
            c === "cat" ? "bg-ink" : c === "dog" ? "border border-ink" : "border border-ink/20",
          )}
        />
      ))}
    </div>
  );
}

function Bars({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  const list = values.length ? values : Array<number>(12).fill(0);
  return (
    <div className="flex h-9 items-end gap-[3px]">
      {list.slice(0, 14).map((v, i) => (
        <span key={i} className={cn("w-[3px] rounded-full", values.length ? "bg-ink" : "bg-ink/15")} style={{ height: `${Math.max(12, (v / max) * 100)}%` }} />
      ))}
    </div>
  );
}

function Rings({ on, total }: { on: number; total: number }) {
  const n = Math.max(total, 1);
  return (
    <div className="flex items-center gap-1">
      {Array.from({ length: Math.min(n, 6) }, (_, i) => (
        <span key={i} className={cn("size-4 rounded-full border-[1.5px] border-ink", i < on ? "bg-ink" : "")} />
      ))}
    </div>
  );
}

function Segments({ filled, total }: { filled: number; total: number }) {
  const n = 10;
  const k = total ? Math.round((filled / total) * n) : 0;
  return (
    <div className="flex items-center gap-[3px]">
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className={cn("h-5 w-[5px] rounded-full", i < k ? "bg-ink" : "bg-ink/15")} />
      ))}
    </div>
  );
}

/** Semicircle gauge on the dark panel; `pct` 0–100 or null. */
function Gauge({ pct }: { pct: number | null }) {
  const p = Math.max(0, Math.min(100, pct ?? 0));
  const a = Math.PI * (1 - p / 100);
  const cx = 110;
  const cy = 110;
  const r = 92;
  const nx = cx + Math.cos(a) * (r - 6);
  const ny = cy - Math.sin(a) * (r - 6);
  return (
    <svg viewBox="0 0 220 124" className="w-full" aria-hidden="true">
      <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`} fill="none" stroke="var(--color-deep-line)" strokeWidth="14" strokeLinecap="round" />
      <path
        d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
        fill="none"
        stroke="var(--color-deep-ink)"
        strokeWidth="2"
        strokeLinecap="round"
        pathLength={100}
        strokeDasharray={`${p} 100`}
      />
      {Array.from({ length: 21 }, (_, i) => {
        const t = Math.PI * (1 - i / 20);
        return (
          <line
            key={i}
            x1={cx + Math.cos(t) * (r - 14)}
            y1={cy - Math.sin(t) * (r - 14)}
            x2={cx + Math.cos(t) * (r - (i % 5 === 0 ? 22 : 18))}
            y2={cy - Math.sin(t) * (r - (i % 5 === 0 ? 22 : 18))}
            stroke="var(--color-deep-muted)"
            strokeWidth="1"
          />
        );
      })}
      <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="var(--color-deep-ink)" strokeWidth="1.5" />
      <circle cx={nx} cy={ny} r="4" fill="var(--color-deep-ink)" />
      <circle cx={cx} cy={cy} r="4" fill="var(--color-deep)" stroke="var(--color-deep-ink)" strokeWidth="1.5" />
    </svg>
  );
}

/* ---------- page ---------- */

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ w?: string }> }) {
  const { w } = await searchParams;
  const weekOffset = Math.max(-52, Math.min(52, Number.parseInt(w ?? "0", 10) || 0));

  const now = new Date();
  const today = localDate(now);
  const allVisits = listVisits();
  const todayVisits = allVisits.filter((v) => localDate(v.opened_at) === today);
  const pets = listPets();
  const tags = listTags();
  const devices = listDevices();
  const metrics = getPublicMetrics();

  const openVisits = todayVisits.filter((v) => v.status === "open").length;
  const assignedTags = tags.filter((t) => t.pet_id !== null).length;
  const onlineDevices = devices.filter((d) => d.online).length;
  const cats = pets.filter((p) => p.species === "cat").length;
  const dogs = pets.length - cats;
  const weights = pets.map((p) => p.last_weight_kg).filter((x): x is number => x !== null);

  const perDay = new Map<string, number>();
  for (const v of allVisits) {
    const d = localDate(v.opened_at);
    perDay.set(d, (perDay.get(d) ?? 0) + 1);
  }

  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) + weekOffset * 7);
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday.getTime() + i * DAY + 12 * 3600_000);
    const key = localDate(d);
    return { key, day: d.getDate(), label: WEEKDAYS[i], month: d.getMonth(), count: perDay.get(key) ?? 0 };
  });
  const last7 = Array.from({ length: 7 }, (_, i) => perDay.get(localDate(new Date(now.getTime() - (6 - i) * DAY))) ?? 0);
  const recent = allVisits.slice(0, 5);

  return (
    <div className="flex flex-col gap-5 lg:min-h-[calc(100dvh-148px)]">
      {/* Title row + week strip */}
      <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <h1 className="text-[44px] font-normal leading-none tracking-[-0.04em] text-ink md:text-[52px]">Dashboard</h1>
          <p className="mt-3 max-w-[340px] text-[15px] leading-snug text-muted">
            {greeting(now.getHours())}. {todayVisits.length === 0 ? "No pets checked in yet today." : `${todayVisits.length} ${todayVisits.length === 1 ? "pet has" : "pets have"} checked in today, ${openVisits} still open.`}
          </p>
        </div>

        <nav aria-label="Week" className="flex items-center gap-1 sm:gap-2">
          <span className="hidden w-9 text-sm text-muted sm:block">{MONTHS[week[0].month]}</span>
          <Link href={`/app?w=${weekOffset - 1}`} aria-label="Previous week" className="glass glass-press grid size-9 shrink-0 place-items-center rounded-full text-ink">
            <ChevronLeft size={16} strokeWidth={1.6} />
          </Link>
          <ol className="grid flex-1 grid-cols-7">
            {week.map((d) => {
              const isToday = d.key === today;
              return (
                <li key={d.key}>
                  <Link
                    href={`/app/visits?date=${d.key}`}
                    aria-label={`${d.label} ${d.day}: ${d.count} visits`}
                    aria-current={isToday ? "date" : undefined}
                    className={cn(
                      "flex min-w-[40px] flex-col items-center rounded-full px-1.5 py-1.5 sm:min-w-[54px]",
                      isToday ? "bg-ink text-bg" : "text-ink hover:bg-ink/5",
                    )}
                  >
                    <span className="flex items-start gap-[3px]">
                      <span data-num className={cn("text-[22px] leading-tight sm:text-[26px]", isToday ? "font-medium" : "font-light")}>
                        {d.day}
                      </span>
                      <span aria-hidden="true" className="mt-1.5 flex w-[3px] flex-col gap-[3px]">
                        {Array.from({ length: Math.min(d.count, 3) }, (_, i) => (
                          <span key={i} className={cn("size-[3px] rounded-full", isToday ? "bg-bg" : "bg-accent")} />
                        ))}
                      </span>
                    </span>
                    <span className={cn("text-[11px]", isToday ? "text-bg/70" : "text-muted")}>{d.label}</span>
                  </Link>
                </li>
              );
            })}
          </ol>
          <Link href={`/app?w=${weekOffset + 1}`} aria-label="Next week" className="glass glass-press grid size-9 shrink-0 place-items-center rounded-full text-ink">
            <ChevronRight size={16} strokeWidth={1.6} />
          </Link>
          <span className="hidden w-9 text-right text-sm text-muted sm:block">{MONTHS[week[6].month]}</span>
        </nav>
      </div>

      <section aria-label="Overview" className="grid flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 xl:grid-rows-2">
          <Link href="/app/live" className="group flex min-h-[210px] flex-col rounded-[26px] bg-accent p-5 text-accent-ink">
            <div className="flex items-start justify-between">
              <span className="grid size-10 place-items-center rounded-full border border-accent-ink/40">
                <Activity aria-hidden="true" size={17} strokeWidth={1.5} />
              </span>
              <span className="grid size-10 place-items-center rounded-full bg-accent-ink text-accent transition-transform duration-200 group-hover:rotate-45">
                <ArrowUpRight aria-hidden="true" size={17} strokeWidth={1.8} />
              </span>
            </div>
            <p className="mt-4 text-[17px] font-medium tracking-[-0.01em]">Live intake</p>
            <p className="text-xs opacity-75">{onlineDevices > 0 ? "Scale station online" : "Scale station offline"}</p>
            <p className="mt-auto pt-4 text-[15px] leading-snug">
              {openVisits > 0
                ? `${openVisits} ${openVisits === 1 ? "visit is" : "visits are"} open. Scan a tag at the station to weigh the next pet.`
                : "No open visits. Scan a tag at the station to check a pet in."}
            </p>
          </Link>

          <StatCard
            href="/app/visits"
            icon={ClipboardList}
            title="Today's visits"
            sub={`${openVisits} open · last 7 days`}
            value={todayVisits.length}
            viz={<Sparkline values={last7} />}
          />
          <StatCard
            href="/app/pets"
            icon={PawPrint}
            title="Registered pets"
            sub={`${cats} ${cats === 1 ? "cat" : "cats"} · ${dogs} ${dogs === 1 ? "dog" : "dogs"}`}
            value={pets.length}
            viz={<SpeciesDots cats={cats} dogs={dogs} />}
          />
          <StatCard
            href="/app/visits"
            icon={Scale}
            title="Saved weights"
            sub="Latest weight per pet"
            value={metrics.saved}
            viz={<Bars values={weights} />}
          />
          <StatCard
            href="/app/device"
            icon={Cpu}
            title="Scale stations"
            sub={onlineDevices > 0 ? "Reporting now" : "Waiting for heartbeat"}
            value={onlineDevices}
            unit={`/ ${devices.length}`}
            viz={<Rings on={onlineDevices} total={devices.length} />}
          />
          <StatCard
            href="/app/tags"
            icon={Nfc}
            title="RFID tags"
            sub="Assigned to a pet"
            value={assignedTags}
            unit={`/ ${tags.length}`}
            viz={<Segments filled={assignedTags} total={tags.length} />}
          />
        </div>

        <aside aria-labelledby="recent-title" className="flex flex-col rounded-[28px] bg-deep p-5 text-deep-ink md:p-6">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="recent-title" className="text-[26px] font-normal leading-none tracking-[-0.03em]">
              Recent visits
            </h2>
            <Link href="/app/visits" className="text-xs text-deep-muted hover:text-deep-ink">
              All visits
            </Link>
          </div>

          {recent.length === 0 ? (
            <p className="mt-4 rounded-[20px] border border-dashed border-deep-line p-5 text-sm text-deep-muted">
              No visits yet. Scan a tag at the station to record the first one.
            </p>
          ) : (
            <ul className="mt-4 flex flex-col gap-2">
              {recent.map((v) => (
                <li key={v.id}>
                  <Link
                    href={`/app/pets/${v.pet_id}`}
                    className="flex h-14 items-center gap-3 rounded-full border border-deep-line bg-deep-raise pl-2 pr-4 transition-colors duration-150 hover:border-deep-ink/30"
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-full border border-deep-ink/40">
                      <SpeciesIcon species={v.species} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium">{v.pet_name}</span>
                      <span className="block text-[11px] text-deep-muted">
                        {hhmm(v.opened_at)} · {v.measurement_count} {v.measurement_count === 1 ? "reading" : "readings"}
                      </span>
                    </span>
                    <span className={cn("text-xs", v.status === "open" ? "text-deep-ink" : "text-deep-muted")}>
                      {v.status === "open" ? "Open" : "Closed"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-5 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-4 border-t border-deep-line pt-5 lg:mt-auto">
            <dl className="flex flex-col gap-2.5 text-sm">
              {[
                ["Weight error", metrics.mae_kg === null ? "--" : `${metrics.mae_kg.toFixed(3)} kg`],
                ["Trials", String(metrics.trials)],
                ["Tag scans", String(metrics.scans)],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3">
                  <dt className="text-deep-muted">{k}</dt>
                  <dd data-num>{v}</dd>
                </div>
              ))}
            </dl>
            <div className="flex w-[150px] flex-col items-center">
              <Gauge pct={metrics.tag_read_pct} />
              <p data-num className="-mt-1 text-[28px] font-light leading-none tracking-[-0.03em]">
                {metrics.tag_read_pct === null ? "--" : metrics.tag_read_pct.toFixed(1)}
                <span className="ml-0.5 text-xs text-deep-muted">%</span>
              </p>
              <p className="mt-1 text-[11px] text-deep-muted">Tag read rate</p>
            </div>
          </div>
        </aside>
      </section>
    </div>
  );
}
