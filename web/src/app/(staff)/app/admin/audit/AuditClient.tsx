"use client";

import { useMemo, useState } from "react";
import { History, Search } from "lucide-react";
import { DataTable, EmptyState, fmtDateTime, Input, Pagination, Select, useLiveRefresh, usePagination, type DataTableColumn } from "@/components/app";
import { humanAction, humanEntity, SectionHeader } from "../_ui/shared";

export type AuditRow = {
  id: number;
  at: string;
  user_name: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  detail: string | null;
};

const GROUPS: { value: string; label: string }[] = [
  { value: "", label: "All changes" },
  { value: "user.", label: "Sign-ins and users" },
  { value: "pet.", label: "Pets" },
  { value: "tag.", label: "Tags" },
  { value: "reading.", label: "Readings" },
  { value: "flag.", label: "Flags" },
  { value: "visit.", label: "Visits" },
  { value: "care_item.", label: "Care schedules" },
  { value: "device.", label: "Devices" },
];

export function AuditClient({ rows, limit }: { rows: AuditRow[]; limit: number }) {
  useLiveRefresh(["admin", "pets", "care", "flags", "queue"]);
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("");

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (group && !r.action.startsWith(group)) return false;
      if (!term) return true;
      return [r.user_name ?? "Scale", humanAction(r.action), r.action, humanEntity(r.entity), r.entity_id ?? "", r.detail ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(term);
    });
  }, [rows, q, group]);
  const pager = usePagination(filtered, 20);

  const columns: DataTableColumn<AuditRow>[] = [
    { key: "at", header: "When", render: (r) => <span data-num className="text-muted">{fmtDateTime(r.at)}</span> },
    { key: "who", header: "Who", render: (r) => r.user_name ?? "Scale" },
    { key: "action", header: "Action", render: (r) => <span className="font-medium">{humanAction(r.action)}</span> },
    {
      key: "entity",
      header: "On",
      render: (r) => (
        <span>
          {humanEntity(r.entity)}
          {r.entity_id ? (
            <span data-num className="ml-1.5 font-mono text-xs text-muted">
              {r.entity_id}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: "detail",
      header: "Detail",
      className: "max-w-[360px]",
      render: (r) => (
        <span className="block truncate text-muted" title={r.detail ?? undefined}>
          {r.detail ?? "–"}
        </span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <SectionHeader
        title="Audit log"
        description={
          <>
            Who changed what, and when. Showing the latest <span data-num>{limit}</span> entries.
          </>
        }
      />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative w-full sm:max-w-sm">
          <Search aria-hidden="true" size={16} strokeWidth={1.6} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
          <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search person, pet, tag or detail" aria-label="Search the audit log" className="pl-10!" />
        </div>
        <div className="w-full sm:w-56">
          <Select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Filter by kind of change">
            {GROUPS.map((g) => (
              <option key={g.value} value={g.value}>
                {g.label}
              </option>
            ))}
          </Select>
        </div>
        <p data-num className="text-sm text-muted sm:ml-auto" aria-live="polite">
          {filtered.length} {filtered.length === 1 ? "entry" : "entries"}
        </p>
      </div>
      <DataTable
        caption="Audit log"
        columns={columns}
        rows={pager.pageItems}
        rowKey={(r) => r.id}
        empty={<EmptyState icon={History} title={rows.length ? "No entries match." : "Nothing logged yet."} />}
      />
      <Pagination page={pager.page} pageCount={pager.pageCount} onChange={pager.setPage} label="audit entries" />
    </div>
  );
}
