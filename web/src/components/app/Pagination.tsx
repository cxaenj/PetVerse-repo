"use client";

import { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { cn } from "./cn";

/** Page numbers to show, with "…" gaps: 1 2 3 … 8 9 10 near the ends, 1 … 4 5 6 … 10 in the middle. */
export function pageList(page: number, count: number): (number | "gap")[] {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i + 1);
  if (page <= 2 || page >= count - 1) return [1, 2, 3, "gap", count - 2, count - 1, count];
  if (page === 3) return [1, 2, 3, 4, "gap", count];
  if (page === count - 2) return [1, "gap", count - 3, count - 2, count - 1, count];
  return [1, "gap", page - 1, page, page + 1, "gap", count];
}

/** Client-side paging over an in-memory list. Jumps back to page 1 when the list changes size (search, filter). */
export function usePagination<T>(items: T[], pageSize: number) {
  // The page is remembered together with the list size it was chosen for; a new size means page 1.
  const [chosen, setChosen] = useState({ page: 1, size: items.length });
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(chosen.size === items.length ? chosen.page : 1, pageCount);
  const setPage = (page: number) => setChosen({ page, size: items.length });
  const pageItems = useMemo(
    () => items.slice((current - 1) * pageSize, current * pageSize),
    [items, current, pageSize],
  );
  return { page: current, setPage, pageCount, pageItems };
}

export type PaginationProps = {
  page: number;
  pageCount: number;
  onChange: (page: number) => void;
  /** What is being paged, for screen readers ("pets", "visits"). */
  label?: string;
  className?: string;
};

const edgeBtn =
  "glass-press inline-flex h-10 items-center gap-2 rounded-full border border-line bg-panel px-4 text-sm font-medium text-ink transition-colors duration-150 hover:border-ink/30 disabled:pointer-events-none disabled:opacity-40";

/** Previous · 1 2 3 … 8 9 10 · Next. Renders nothing when everything fits on one page. */
export function Pagination({ page, pageCount, onChange, label = "results", className }: PaginationProps) {
  if (pageCount <= 1) return null;
  const go = (p: number) => onChange(Math.min(pageCount, Math.max(1, p)));
  return (
    <nav aria-label={`Pages of ${label}`} className={cn("flex items-center justify-between gap-3 pt-2", className)}>
      <button type="button" onClick={() => go(page - 1)} disabled={page === 1} className={edgeBtn}>
        <ArrowLeft aria-hidden="true" size={16} strokeWidth={1.75} />
        <span className="hidden sm:inline">Previous</span>
      </button>

      <ol className="hidden items-center gap-1 sm:flex">
        {pageList(page, pageCount).map((p, i) =>
          p === "gap" ? (
            <li key={`gap-${i}`} aria-hidden="true" className="grid size-10 place-items-center text-sm text-muted">
              &hellip;
            </li>
          ) : (
            <li key={p}>
              <button
                type="button"
                onClick={() => go(p)}
                aria-label={`Page ${p}`}
                aria-current={p === page ? "page" : undefined}
                data-num
                className={cn(
                  "grid size-10 place-items-center rounded-full text-sm transition-colors duration-150",
                  p === page ? "bg-ink font-medium text-bg" : "text-ink hover:bg-ink/5",
                )}
              >
                {p}
              </button>
            </li>
          ),
        )}
      </ol>
      <p data-num className="text-sm text-muted sm:hidden" aria-live="polite">
        Page {page} of {pageCount}
      </p>

      <button type="button" onClick={() => go(page + 1)} disabled={page === pageCount} className={edgeBtn}>
        <span className="hidden sm:inline">Next</span>
        <ArrowRight aria-hidden="true" size={16} strokeWidth={1.75} />
      </button>
    </nav>
  );
}
