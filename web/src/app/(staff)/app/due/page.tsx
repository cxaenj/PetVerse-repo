import { dueLists, type DueFilter } from "@/server/clinic";
import { DueClient } from "./DueClient";

export const dynamic = "force-dynamic";

const FILTERS: DueFilter[] = ["overdue", "7", "30", "all"];

export default async function DuePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const rawFilter = typeof sp.filter === "string" ? sp.filter : "";
  const rawSpecies = typeof sp.species === "string" ? sp.species : "";
  const filter: DueFilter = (FILTERS as string[]).includes(rawFilter) ? (rawFilter as DueFilter) : "30";
  const species = rawSpecies === "cat" || rawSpecies === "dog" ? rawSpecies : undefined;

  // One load of the due data, filtered four ways for the tab counts.
  const lists = await dueLists(FILTERS, species);
  const counts = Object.fromEntries(FILTERS.map((f) => [f, lists[f].length])) as Record<DueFilter, number>;

  return <DueClient rows={lists[filter]} filter={filter} species={species ?? "all"} counts={counts} />;
}
