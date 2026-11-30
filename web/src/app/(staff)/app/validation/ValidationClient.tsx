"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ChartColumn,
  Check,
  Download,
  ExternalLink,
  Link2,
  MoveHorizontal,
  Nfc,
  Plus,
  Scale,
  Target,
  X,
  type LucideIcon,
} from "lucide-react";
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
  EmptyState,
  Field,
  Input,
  PageHeader,
  Select,
  buttonClass,
  cn,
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

function ChartHead({ icon: Icon, title, sub }: { icon: LucideIcon; title: string; sub: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-10 place-items-center rounded-full border border-line text-ink">
        <Icon aria-hidden="true" size={17} strokeWidth={1.5} />
      </span>
      <div>
        <h2 className="text-[15px] font-medium text-ink">{title}</h2>
        <p className="text-xs text-muted">{sub}</p>
      </div>
    </div>
  );
}

/** Pass = filled check, fail = filled cross, pending = dashed hollow ring. */
function StatusRing({ status }: { status: TestRow["status"] }) {
  const label = status === "pass" ? "Passed" : status === "fail" ? "Failed" : "Pending";
  if (status === "pending") {
    return (
      <span className="flex items-center gap-1.5 text-[11px] text-muted">
        {label}
        <span aria-hidden="true" className="size-7 rounded-full border-[1.5px] border-dashed border-ink/35" />
      </span>
    );
  }
  const Icon = status === "pass" ? Check : X;
  return (
    <span className={cn("flex items-center gap-1.5 text-[11px] font-medium", status === "pass" ? "text-ok" : "text-bad")}>
      {label}
      <span aria-hidden="true" className={cn("grid size-7 place-items-center rounded-full text-panel", status === "pass" ? "bg-ok" : "bg-bad")}>
        <Icon size={15} strokeWidth={2.5} />
      </span>
    </span>
  );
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

  const passed = tests.filter((t) => t.status === "pass").length;
  const failed = tests.filter((t) => t.status === "fail").length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Validation"
        description="T01–T10 test protocol tracking, weight accuracy trials, and CSV export."
        actions={
          <a href="/api/validation/export" className={cn(buttonClass({ variant: "secondary", size: "md" }), "rounded-full! px-5")}>
            <Download className="h-4 w-4" />
            Export CSV
          </a>
        }
      />

      {err ? <p className="text-sm text-bad">{err}</p> : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { icon: Scale, label: "Mean absolute error", value: metrics.mae_kg, unit: "kg", digits: 3, sub: `${metrics.trial_count} trials` },
          { icon: MoveHorizontal, label: "Measured spread", value: metrics.spread_kg, unit: "kg", digits: 3, sub: `${metrics.trial_count} trials` },
          { icon: Nfc, label: "Tag read rate", value: metrics.tag_read_pct, unit: "%", digits: 1, sub: `${metrics.scan_count} assigned scans` },
          { icon: Link2, label: "Association accuracy", value: metrics.association_pct, unit: "%", digits: 1, sub: `${metrics.assoc_count} matched scans` },
        ].map(({ icon: Icon, label, value, unit, digits, sub }) => (
          <div key={label} className="flex min-h-[150px] flex-col rounded-[26px] border border-line bg-panel p-5 transition-colors duration-150 hover:border-ink/25">
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-full border border-line text-ink">
                <Icon aria-hidden="true" size={17} strokeWidth={1.5} />
              </span>
              <p className="text-sm font-medium text-ink">{label}</p>
            </div>
            <p className="mt-auto pt-4 text-ink">
              <span data-num className="text-[36px] font-light leading-none tracking-[-0.03em]">
                {value === null ? "--" : value.toFixed(digits)}
              </span>
              <span className="ml-1 text-xs text-muted">{unit}</span>
            </p>
            <p data-num className="mt-1 text-xs text-muted">{sub}</p>
          </div>
        ))}
      </div>

      <section aria-labelledby="protocol-title" className="space-y-4">
        <div className="flex flex-col gap-4 rounded-[26px] border border-line bg-panel p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 id="protocol-title" className="text-[17px] font-medium tracking-[-0.01em] text-ink">
              Test protocol T01–T10
            </h2>
            <p className="mt-1 flex items-baseline gap-1.5 text-ink">
              <span data-num className="text-[40px] font-light leading-none tracking-[-0.03em]">
                {passed}
              </span>
              <span data-num className="text-sm text-muted">/ {tests.length} passed</span>
              {failed > 0 ? <span className="ml-2 text-xs text-bad">{failed} failed</span> : null}
            </p>
          </div>
          <ol aria-hidden="true" className="flex flex-1 items-center gap-1.5 sm:max-w-[420px]">
            {tests.map((t) => (
              <li
                key={t.test_id}
                title={`${t.test_id}: ${t.status}`}
                className={cn(
                  "h-3 flex-1 rounded-full",
                  t.status === "pass" ? "bg-ok" : t.status === "fail" ? "bg-bad" : "border border-dashed border-ink/30",
                )}
              />
            ))}
          </ol>
        </div>

        {tests.length === 0 ? (
          <div className="rounded-[26px] border border-line bg-panel p-8">
            <EmptyState title="No validation tests seeded." />
          </div>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {tests.map((t) => {
              const busy = savingTest === t.test_id;
              const evidence = evidenceDraft[t.test_id] ?? t.evidence_url ?? "";
              return (
                <li
                  key={t.test_id}
                  className={cn(
                    "flex min-h-[260px] flex-col rounded-[26px] border bg-panel p-4",
                    t.status === "pass" ? "border-ok/35" : t.status === "fail" ? "border-bad/35" : "border-line",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span data-num className="text-[34px] font-light leading-none tracking-[-0.03em] text-ink">
                      {t.test_id}
                    </span>
                    <StatusRing status={t.status} />
                  </div>
                  <p className="mt-3 text-sm font-medium leading-snug text-ink">{t.title ?? "Untitled test"}</p>
                  <p className="mt-1 line-clamp-2 text-xs text-muted" title={t.notes ?? undefined}>
                    {t.notes || "No notes yet."}
                  </p>
                  {t.evidence_url ? (
                    <a
                      href={t.evidence_url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-flex items-center gap-1 truncate text-xs text-accent hover:underline"
                    >
                      <ExternalLink aria-hidden="true" size={12} />
                      Evidence
                    </a>
                  ) : null}

                  <div className="mt-auto space-y-2 pt-4">
                    <Input
                      aria-label={`Evidence URL for ${t.test_id}`}
                      value={evidence}
                      onChange={(e) => setEvidenceDraft((prev) => ({ ...prev, [t.test_id]: e.target.value }))}
                      placeholder="Evidence URL or photo path"
                      className="h-9 rounded-full! px-4 text-xs"
                    />
                    <div className="flex items-center gap-2">
                      <Select
                        aria-label={`Status for ${t.test_id}`}
                        value={t.status}
                        disabled={busy}
                        onChange={(e) => updateTest(t.test_id, e.target.value as TestRow["status"], evidence || undefined)}
                        className="h-9 min-w-0 flex-1 rounded-full! pl-4 text-xs"
                      >
                        <option value="pending">pending</option>
                        <option value="pass">pass</option>
                        <option value="fail">fail</option>
                      </Select>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => updateTest(t.test_id, t.status, evidence || undefined)}
                        className="h-9 rounded-full! px-4"
                      >
                        {busy ? "Saving" : "Save"}
                      </Button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-[26px] border border-line bg-panel p-5">
          <ChartHead icon={Target} title="Measured vs reference" sub="Dots on the dashed line are perfect readings" />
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
                      borderRadius: "14px",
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
              <div className="flex h-full items-center justify-center rounded-[20px] border border-dashed border-line text-xs text-muted">
                Record trials below to plot measured vs reference.
              </div>
            )}
          </div>
        </div>

        <div className="space-y-3 rounded-[26px] border border-line bg-panel p-5">
          <ChartHead icon={ChartColumn} title="Error per trial" sub="Absolute difference in kg" />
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
                      borderRadius: "14px",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="abs_error_kg" name="Abs error (kg)" fill="var(--color-accent)" isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center rounded-[20px] border border-dashed border-line text-xs text-muted">
                No trial errors recorded yet.
              </div>
            )}
          </div>
        </div>
      </div>

      <section aria-labelledby="trial-title" className="rounded-[26px] bg-deep p-5 text-deep-ink md:p-6">
        <div className="mb-4 flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-full border border-deep-ink/40">
            <Plus aria-hidden="true" size={17} strokeWidth={1.6} />
          </span>
          <div>
            <h2 id="trial-title" className="text-[17px] font-medium tracking-[-0.01em]">Record a trial</h2>
            <p className="text-xs text-deep-muted">Weigh a known mass, then enter both numbers</p>
          </div>
        </div>
        <form onSubmit={handleAddTrial} className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-5 [&_label]:text-deep-muted">
          <Field label="Test ID" id="trial-test">
            <Select value={trialTestId} onChange={(e) => setTrialTestId(e.target.value)} className="rounded-full! border-deep-line! bg-deep-raise! px-4 text-deep-ink! placeholder:text-deep-muted!">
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
              className="rounded-full! border-deep-line! bg-deep-raise! px-4 text-deep-ink! placeholder:text-deep-muted!"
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
              className="rounded-full! border-deep-line! bg-deep-raise! px-4 text-deep-ink! placeholder:text-deep-muted!"
            />
          </Field>
          <Field label="Notes" id="trial-notes">
            <Input
              value={trialNotes}
              onChange={(e) => setTrialNotes(e.target.value)}
              placeholder="Calibration mass"
              className="rounded-full! border-deep-line! bg-deep-raise! px-4 text-deep-ink! placeholder:text-deep-muted!"
            />
          </Field>
          <Button type="submit" disabled={trialBusy} className="h-9 rounded-full! bg-deep-ink! text-deep!">
            {trialBusy ? "Adding..." : "Add trial"}
          </Button>
        </form>
      </section>

    </div>
  );
}
