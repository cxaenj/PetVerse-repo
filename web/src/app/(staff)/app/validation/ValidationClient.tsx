"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  Field,
  Input,
  Num,
  PageHeader,
  Select,
  StatusBadge,
  buttonClass,
  type DataTableColumn,
} from "@/components/app";

type TestRow = {
  test_id: string;
  title?: string;
  status: "pending" | "pass" | "fail";
  notes: string | null;
  evidence_url: string | null;
  updated_at: string | null;
};

type TrialRow = {
  id: number;
  test_id: string;
  reference_kg: number;
  measured_kg: number;
  abs_error_kg: number;
  notes: string | null;
  at: string;
};

type ValidationMetrics = {
  mae_kg: number | null;
  trial_count: number;
  spread_kg: number | null;
  tag_read_pct: number | null;
  scan_count: number;
  association_pct: number | null;
  assoc_count: number;
};

function testTone(status: TestRow["status"]): "ok" | "bad" | "idle" {
  if (status === "pass") return "ok";
  if (status === "fail") return "bad";
  return "idle";
}

export function ValidationClient({
  tests,
  trials,
  metrics,
}: {
  tests: TestRow[];
  trials: TrialRow[];
  metrics: ValidationMetrics;
}) {
  const router = useRouter();
  const [savingTest, setSavingTest] = useState<string | null>(null);
  const [evidenceDraft, setEvidenceDraft] = useState<Record<string, string>>({});

  const [trialTestId, setTrialTestId] = useState("T04");
  const [refKg, setRefKg] = useState("");
  const [measKg, setMeasKg] = useState("");
  const [trialNotes, setTrialNotes] = useState("");
  const [trialBusy, setTrialBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const updateTest = async (testId: string, status: TestRow["status"], evidenceUrl?: string) => {
    setSavingTest(testId);
    setErr(null);
    try {
      const res = await fetch(`/api/validation/tests/${testId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          evidence_url: evidenceUrl,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setErr(body.error ?? "Failed to update test.");
      } else {
        router.refresh();
      }
    } catch {
      setErr("Network error while updating test.");
    } finally {
      setSavingTest(null);
    }
  };

  const handleAddTrial = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = Number(refKg);
    const m = Number(measKg);
    if (!Number.isFinite(r) || !Number.isFinite(m) || r <= 0 || m <= 0) {
      setErr("Reference and measured weights must be positive numbers.");
      return;
    }
    setTrialBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/validation/trials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          test_id: trialTestId,
          reference_kg: r,
          measured_kg: m,
          notes: trialNotes.trim(),
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setErr(body.error ?? "Failed to record trial.");
      } else {
        setRefKg("");
        setMeasKg("");
        setTrialNotes("");
        router.refresh();
      }
    } catch {
      setErr("Network error while recording trial.");
    } finally {
      setTrialBusy(false);
    }
  };

  const maxAxis = Math.max(
    10,
    ...trials.map((t) => Math.max(t.reference_kg, t.measured_kg)),
  );

  const testColumns: DataTableColumn<TestRow>[] = [
    {
      key: "test_id",
      header: "Test",
      render: (r) => (
        <span data-num className="font-mono text-xs font-medium text-ink">
          {r.test_id}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusBadge tone={testTone(r.status)}>{r.status}</StatusBadge>,
    },
    {
      key: "evidence",
      header: "Evidence URL",
      render: (r) => (
        <Input
          aria-label={`Evidence URL for ${r.test_id}`}
          value={evidenceDraft[r.test_id] ?? r.evidence_url ?? ""}
          onChange={(e) => setEvidenceDraft((prev) => ({ ...prev, [r.test_id]: e.target.value }))}
          placeholder="https://... or photo path"
          className="h-8 text-xs"
        />
      ),
    },
    {
      key: "action",
      header: "Update",
      align: "right",
      render: (r) => (
        <div className="inline-flex items-center gap-2">
          <Select
            aria-label={`Status for ${r.test_id}`}
            value={r.status}
            disabled={savingTest === r.test_id}
            onChange={(e) =>
              updateTest(r.test_id, e.target.value as TestRow["status"], evidenceDraft[r.test_id] ?? r.evidence_url)
            }
            className="h-8 w-28 text-xs"
          >
            <option value="pending">pending</option>
            <option value="pass">pass</option>
            <option value="fail">fail</option>
          </Select>
          <Button
            size="sm"
            variant="secondary"
            disabled={savingTest === r.test_id}
            onClick={() => updateTest(r.test_id, r.status, evidenceDraft[r.test_id] ?? r.evidence_url)}
          >
            Save
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Validation"
        description="T01–T10 test protocol tracking, weight accuracy trials, and CSV export."
        actions={
          <a href="/api/validation/export" className={buttonClass({ variant: "secondary", size: "md" })}>
            <Download className="h-4 w-4" />
            Export CSV
          </a>
        }
      />

      {err ? <p className="text-sm text-bad">{err}</p> : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <p className="text-xs text-muted">Mean absolute error</p>
          <p className="mt-1 text-2xl font-semibold text-ink">
            <Num value={metrics.mae_kg} unit="kg" digits={3} />
          </p>
          <p className="mt-1 text-xs text-muted">
            <span data-num>{metrics.trial_count}</span> trials
          </p>
        </Card>
        <Card>
          <p className="text-xs text-muted">Measured spread</p>
          <p className="mt-1 text-2xl font-semibold text-ink">
            <Num value={metrics.spread_kg} unit="kg" digits={3} />
          </p>
          <p className="mt-1 text-xs text-muted">
            <span data-num>{metrics.trial_count}</span> trials
          </p>
        </Card>
        <Card>
          <p className="text-xs text-muted">Tag read rate</p>
          <p className="mt-1 text-2xl font-semibold text-ink">
            <Num value={metrics.tag_read_pct} unit="%" digits={1} />
          </p>
          <p className="mt-1 text-xs text-muted">
            <span data-num>{metrics.scan_count}</span> assigned scans
          </p>
        </Card>
        <Card>
          <p className="text-xs text-muted">Association accuracy</p>
          <p className="mt-1 text-2xl font-semibold text-ink">
            <Num value={metrics.association_pct} unit="%" digits={1} />
          </p>
          <p className="mt-1 text-xs text-muted">
            <span data-num>{metrics.assoc_count}</span> matched scans
          </p>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="text-sm font-semibold text-ink">Measured vs reference (y = x)</h2>
          <div className="h-60 w-full">
            {trials.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-line)" />
                  <XAxis
                    type="number"
                    dataKey="reference_kg"
                    name="Reference"
                    unit=" kg"
                    domain={[0, maxAxis]}
                    tick={{ fontSize: 11, fill: "var(--color-muted)" }}
                  />
                  <YAxis
                    type="number"
                    dataKey="measured_kg"
                    name="Measured"
                    unit=" kg"
                    domain={[0, maxAxis]}
                    tick={{ fontSize: 11, fill: "var(--color-muted)" }}
                    width={52}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--color-panel)",
                      borderColor: "var(--color-line)",
                      borderRadius: "6px",
                      fontSize: "12px",
                    }}
                  />
                  <ReferenceLine
                    segment={[
                      { x: 0, y: 0 },
                      { x: maxAxis, y: maxAxis },
                    ]}
                    stroke="var(--color-muted)"
                    strokeDasharray="4 4"
                  />
                  <Scatter name="Trials" data={trials} fill="var(--color-accent)" isAnimationActive={false} />
                </ScatterChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center rounded-md border border-dashed border-line text-xs text-muted">
                Record trials below to plot measured vs reference.
              </div>
            )}
          </div>
        </Card>

        <Card className="space-y-3">
          <h2 className="text-sm font-semibold text-ink">Absolute error per trial</h2>
          <div className="h-60 w-full">
            {trials.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trials} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-line)" />
                  <XAxis dataKey="id" tick={{ fontSize: 11, fill: "var(--color-muted)" }} />
                  <YAxis
                    tick={{ fontSize: 11, fill: "var(--color-muted)" }}
                    unit=" kg"
                    width={52}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--color-panel)",
                      borderColor: "var(--color-line)",
                      borderRadius: "6px",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="abs_error_kg" name="Abs error (kg)" fill="var(--color-accent)" isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center rounded-md border border-dashed border-line text-xs text-muted">
                No trial errors recorded yet.
              </div>
            )}
          </div>
        </Card>
      </div>

      <Card>
        <h2 className="mb-3 text-sm font-semibold text-ink">Record validation trial</h2>
        <form onSubmit={handleAddTrial} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5 items-end">
          <Field label="Test ID" id="trial-test">
            <Select value={trialTestId} onChange={(e) => setTrialTestId(e.target.value)}>
              {tests.map((t) => (
                <option key={t.test_id} value={t.test_id}>
                  {t.test_id}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Reference (kg)" id="trial-ref">
            <Input
              type="number"
              step="0.001"
              min="0.001"
              max="60"
              value={refKg}
              onChange={(e) => setRefKg(e.target.value)}
              placeholder="5.000"
              required
            />
          </Field>
          <Field label="Measured (kg)" id="trial-meas">
            <Input
              type="number"
              step="0.001"
              min="0.001"
              max="60"
              value={measKg}
              onChange={(e) => setMeasKg(e.target.value)}
              placeholder="5.015"
              required
            />
          </Field>
          <Field label="Notes" id="trial-notes">
            <Input
              value={trialNotes}
              onChange={(e) => setTrialNotes(e.target.value)}
              placeholder="Calibration mass"
            />
          </Field>
          <Button type="submit" disabled={trialBusy}>
            {trialBusy ? "Adding..." : "Add trial"}
          </Button>
        </form>
      </Card>

      <div className="space-y-2">
        <h2 className="text-sm font-semibold text-ink">Test protocol T01–T10</h2>
        <DataTable
          columns={testColumns}
          rows={tests}
          rowKey={(r) => r.test_id}
          caption="Validation tests"
          empty={<EmptyState title="No validation tests seeded." />}
        />
      </div>
    </div>
  );
}
