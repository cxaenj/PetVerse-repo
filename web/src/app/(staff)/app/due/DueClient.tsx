"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarCheck, CalendarDays, Filter, FlaskConical, PawPrint, Phone, Syringe, UserRound } from "lucide-react";
import {
  Card,
  cn,
  DueBadge,
  EmptyState,
  PageHeader,
  Pagination,
  PetAvatar,
  Select,
  SpeciesIcon,
  dueIn,
  fmtDate,
  useLiveRefresh,
  usePagination,
} from "@/components/app";

type Filter = "overdue" | "7" | "30" | "all";
type SpeciesFilter = "all" | "cat" | "dog";

export type DueListRow = {
  pet_id: number;
  pet_name: string;
  species: "cat" | "dog";
  breed: string | null;
  photo_updated_at: string | null;
  owner_name: string;
  owner_phone: string | null;
  item_id: number;
  item_name: string;
  kind: "vaccine" | "test";
  next_due_at: string;
  status: "overdue" | "due_soon" | "up_to_date";
};

const FILTERS: { key: Filter; label: string; tone: string }[] = [
  { key: "all", label: "All", tone: "border border-line bg-panel text-ink" },
  { key: "overdue", label: "Overdue", tone: "bg-bad/12 text-bad" },
  { key: "7", label: "Due in 7 Days", tone: "bg-info/12 text-info" },
  { key: "30", label: "Due in 30 Days", tone: "bg-warn/20 text-warn-ink" },
];

const EMPTY: Record<Filter, string> = {
  overdue: "Nothing is overdue.",
  "7": "Nothing is due in the next 7 days.",
  "30": "Nothing is due in the next 30 days.",
  all: "No vaccines or tests have been recorded yet.",
};

const KIND = { vaccine: "Vaccine", test: "Test" } as const;

function href(filter: Filter, species: SpeciesFilter) {
  const p = new URLSearchParams();
  if (filter !== "30") p.set("filter", filter);
  if (species !== "all") p.set("species", species);
  const q = p.toString();
  return q ? `/app/due?${q}` : "/app/due";
}

const DATE_TONE: Record<DueListRow["status"], string> = { overdue: "text-bad", due_soon: "text-warn-ink", up_to_date: "text-ok" };

const tel = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

function PhoneLink({ phone }: { phone: string | null }) {
  if (!phone) return <span className="text-xs text-muted">No phone</span>;
  return (
    <a href={tel(phone)} data-num className="mt-1 inline-flex items-center gap-2.5 text-ink underline-offset-2 hover:text-accent hover:underline">
      <Phone aria-hidden="true" size={18} strokeWidth={1.6} className="text-ink/80" />
      {phone}
    </a>
  );
}

export function DueClient({ rows, filter, species, counts }: { rows: DueListRow[]; filter: Filter; species: SpeciesFilter; counts: Record<Filter, number> }) {
  useLiveRefresh(["care", "pets", "queue"]);
  const router = useRouter();
  const pager = usePagination(rows, 25);

  return (
    <div>
      <PageHeader title="Due List" description="Pets with upcoming or overdue care" />

      <div className="mb-6 flex flex-col gap-4 rounded-[24px] border border-line bg-panel px-5 py-4 shadow-[var(--card-shadow)] lg:flex-row lg:items-center">
        <span className="flex items-center gap-2.5 text-[17px] font-semibold text-ink">
          <Filter aria-hidden="true" size={22} strokeWidth={1.7} />
          Filters:
        </span>
        <nav aria-label="Due window" className="flex flex-1 flex-wrap gap-2.5">
          {FILTERS.map((f) => {
            const active = filter === f.key;
            return (
              <Link
                key={f.key}
                href={href(f.key, species)}
                aria-current={active ? "page" : undefined}
                scroll={false}
                className={cn(
                  "inline-flex h-11 items-center rounded-[14px] px-5 text-[15px] font-semibold transition-opacity duration-150",
                  active ? "bg-accent text-accent-ink" : `${f.tone} hover:opacity-85`,
                )}
              >
                {f.label} <span data-num className="ml-1">({counts[f.key]})</span>
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center gap-3 lg:border-l lg:border-line lg:pl-5">
          <label htmlFor="due-species" className="text-[15px] font-semibold text-ink">Species</label>
          <div className="relative">
            <Select
              id="due-species"
              value={species}
              onChange={(e) => router.push(href(filter, e.target.value as SpeciesFilter), { scroll: false })}
              className="h-11 min-w-[160px] rounded-[12px] !pl-11 text-[15px]"
            >
              <option value="all">All</option>
              <option value="cat">Cat</option>
              <option value="dog">Dog</option>
            </Select>
            <span className="pointer-events-none absolute left-4 top-1/2 z-10 -translate-y-1/2 text-ink/80">
              {species === "all" ? <PawPrint aria-hidden="true" size={18} strokeWidth={1.7} /> : <SpeciesIcon species={species} className="h-[18px] w-[18px]" />}
            </span>
          </div>
        </div>
      </div>

      <Card padded={false}>
        {rows.length === 0 ? (
          <EmptyState icon={CalendarCheck} title={EMPTY[filter]}>
            {filter !== "all" ? (
              <Link href={href("all", species)} className="text-accent underline-offset-2 hover:underline">Show every due date</Link>
            ) : (
              "Due dates appear once a vet records a vaccine or test on a visit."
            )}
          </EmptyState>
        ) : (
          <>
            <div className="hidden p-3 md:block">
              <table className="w-full text-[15px]">
                <caption className="sr-only">Due vaccines and tests</caption>
                <thead>
                  <tr className="text-left">
                    <th scope="col" className="w-16 rounded-l-[14px] py-3.5 pl-5 pr-2">#</th>
                    <th scope="col" className="px-3 py-3.5">Pet</th>
                    <th scope="col" className="px-3 py-3.5">Owner &amp; Contact</th>
                    <th scope="col" className="px-3 py-3.5">Care Item</th>
                    <th scope="col" className="px-3 py-3.5">Due Date</th>
                    <th scope="col" className="rounded-r-[14px] px-3 py-3.5">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {pager.pageItems.map((r, i) => (
                    <tr key={`${r.pet_id}-${r.item_id}`} className="border-b border-line transition-colors duration-150 last:border-b-0 hover:bg-surface">
                      <td data-num className="py-3 pl-5 pr-2 text-[19px] font-bold text-ink">{String((pager.page - 1) * 25 + i + 1).padStart(3, "0")}</td>
                      <td className="px-3 py-3">
                        <Link href={`/app/pets/${r.pet_id}`} className="inline-flex items-center gap-3 hover:text-accent">
                          <PetAvatar petId={r.pet_id} name={r.pet_name} species={r.species} photoUpdatedAt={r.photo_updated_at} className="size-14 rounded-[14px]" />
                          <span>
                            <span className="block text-[18px] font-bold text-ink">{r.pet_name}</span>
                            <span className="block text-sm text-ink/75">{r.species === "cat" ? "Cat" : "Dog"}{r.breed ? ` \u2022 ${r.breed}` : ""}</span>
                          </span>
                        </Link>
                      </td>
                      <td className="px-3 py-3">
                        <span className="flex items-center gap-2.5 text-ink">
                          <UserRound aria-hidden="true" size={18} strokeWidth={1.6} className="text-ink/80" />
                          {r.owner_name}
                        </span>
                        <PhoneLink phone={r.owner_phone} />
                      </td>
                      <td className="px-3 py-3">
                        <span className="flex items-center gap-2.5 text-ink">
                          {r.kind === "vaccine" ? (
                            <Syringe aria-hidden="true" size={20} strokeWidth={1.6} className="text-accent" />
                          ) : (
                            <FlaskConical aria-hidden="true" size={20} strokeWidth={1.6} className="text-accent" />
                          )}
                          {r.item_name}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <span data-num className={cn("flex items-center gap-2.5 font-semibold", DATE_TONE[r.status])}>
                          <CalendarDays aria-hidden="true" size={20} strokeWidth={1.7} />
                          {fmtDate(r.next_due_at)}
                        </span>
                        <span data-num className="ml-[30px] text-xs text-muted">{dueIn(r.next_due_at)}</span>
                      </td>
                      <td className="px-3 py-3">
                        <DueBadge status={r.status} className="h-9 min-w-[112px] justify-center px-4 text-[14px]" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-line md:hidden">
              {pager.pageItems.map((r) => (
                <li key={`${r.pet_id}-${r.item_id}`} className="px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <Link href={`/app/pets/${r.pet_id}`} className="inline-flex min-w-0 items-center gap-2.5 font-semibold text-ink">
                      <PetAvatar petId={r.pet_id} name={r.pet_name} species={r.species} photoUpdatedAt={r.photo_updated_at} className="size-11 rounded-[12px]" />
                      <span className="truncate">{r.pet_name}</span>
                    </Link>
                    <DueBadge status={r.status} />
                  </div>
                  <p className="mt-2 text-sm text-ink">
                    {r.item_name} <span className="text-xs text-muted">{KIND[r.kind]}</span>
                  </p>
                  <p data-num className="text-xs text-muted">
                    {fmtDate(r.next_due_at)} · <span className={r.status === "overdue" ? "text-bad" : undefined}>{dueIn(r.next_due_at)}</span>
                  </p>
                  <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
                    <span>{r.owner_name}</span>
                    <PhoneLink phone={r.owner_phone} />
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
      <Pagination className="mt-4" page={pager.page} pageCount={pager.pageCount} onChange={pager.setPage} label="due items" />
    </div>
  );
}
