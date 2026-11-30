"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { VisitListRow } from "@/server/queries";
import {
  Button,
  DataTable,
  EmptyState,
  Num,
  PageHeader,
  SpeciesIcon,
  StatusBadge,
  type DataTableColumn,
} from "@/components/app";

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

  const columns: DataTableColumn<VisitListRow>[] = [
    {
      key: "id",
      header: "Visit",
      render: (r) => (
        <span data-num className="font-mono text-xs text-muted">
          #{r.id}
        </span>
      ),
    },
    {
      key: "pet_name",
      header: "Pet",
      render: (r) => (
        <Link href={`/app/pets/${r.pet_id}`} className="inline-flex items-center gap-2 font-medium text-ink hover:text-accent">
          <SpeciesIcon species={r.species} className="h-4 w-4 text-accent" />
          <span>{r.pet_name}</span>
        </Link>
      ),
    },
    {
      key: "reason",
      header: "Reason",
      render: (r) => <span className="text-ink">{r.reason || "Intake check"}</span>,
    },
    {
      key: "measurement_count",
      header: "Weights",
      align: "right",
      render: (r) => <Num value={r.measurement_count} digits={0} />,
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusBadge tone={r.status === "open" ? "ok" : "idle"}>{r.status}</StatusBadge>,
    },
    {
      key: "opened_at",
      header: "Opened",
      align: "right",
      render: (r) => (
        <span data-num className="text-xs text-muted">
          {r.opened_at.slice(0, 16).replace("T", " ")}
        </span>
      ),
    },
    {
      key: "action",
      header: "",
      align: "right",
      render: (r) =>
        r.status === "open" ? (
          <Button
            size="sm"
            variant="secondary"
            disabled={closingId === r.id}
            onClick={() => handleClose(r.id)}
          >
            {closingId === r.id ? "Closing..." : "Close visit"}
          </Button>
        ) : (
          <span className="text-xs text-muted">Closed</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Visits"
        description={`Clinic intake queue (${today}). Closing a visit prevents further scale saves to it.`}
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" variant={scope === "today" ? "primary" : "secondary"} onClick={() => setScope("today")}>
              {dayLabel ?? "Today"} (<span data-num>{todayVisits.length}</span>)
            </Button>
            <Button size="sm" variant={scope === "all" ? "primary" : "secondary"} onClick={() => setScope("all")}>
              All (<span data-num>{allVisits.length}</span>)
            </Button>
          </div>
        }
      />

      {err ? <p className="text-sm text-bad">{err}</p> : null}

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        caption="Clinic visits"
        empty={<EmptyState title="No visits for this view." />}
      />
    </div>
  );
}
