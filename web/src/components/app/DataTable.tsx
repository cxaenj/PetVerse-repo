import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "./cn";

export type DataTableColumn<T> = {
  key: string;
  header: ReactNode;
  /** Use "right" for numeric columns. */
  align?: "left" | "right";
  /** Defaults to `row[key]`. */
  render?: (row: T) => ReactNode;
  className?: string;
};

export type DataTableProps<T> = {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowHref?: (row: T) => string;
  /** Stable key per row; defaults to the row index. */
  rowKey?: (row: T, index: number) => string | number;
  empty?: ReactNode;
  caption?: string;
  className?: string;
};

/** Dense table: sticky header, 40px rows, hairline rules, right-aligned numbers. */
export function DataTable<T>({ columns, rows, rowHref, rowKey, empty, caption, className }: DataTableProps<T>) {
  return (
    <div className={cn("overflow-auto rounded-md border border-line bg-panel", className)}>
      <table className="w-full border-collapse text-sm">
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <thead className="sticky top-0 z-10 bg-panel">
          <tr className="shadow-[inset_0_-1px_0_var(--color-line)]">
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                className={cn(
                  "h-9 whitespace-nowrap px-3 text-xs font-medium text-muted",
                  c.align === "right" ? "text-right" : "text-left",
                )}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="p-0">
                {empty ?? <p className="px-3 py-8 text-center text-sm text-muted">Nothing here yet.</p>}
              </td>
            </tr>
          ) : (
            rows.map((row, i) => {
              const href = rowHref?.(row);
              return (
                <tr
                  key={rowKey ? rowKey(row, i) : i}
                  className="border-t border-line first:border-t-0 transition-colors duration-150 hover:bg-surface"
                >
                  {columns.map((c, ci) => {
                    const content = c.render ? c.render(row) : (row as Record<string, ReactNode>)[c.key];
                    const align = c.align === "right" ? "justify-end text-right tabular-nums" : "";
                    return (
                      <td key={c.key} className={cn("h-10 whitespace-nowrap p-0 text-ink", c.className)}>
                        {href ? (
                          <Link
                            href={href}
                            tabIndex={ci === 0 ? undefined : -1}
                            className={cn("flex h-10 items-center px-3 focus-visible:outline-offset-[-2px]", align)}
                          >
                            {content}
                          </Link>
                        ) : (
                          <div className={cn("flex h-10 items-center px-3", align)}>{content}</div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
