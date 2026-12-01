"use client";

import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from "recharts";

/** The two validation charts, split out so the page can load Recharts lazily. */
type Trial = { id: number; reference_kg: number; measured_kg: number; abs_error_kg: number };

export function MeasuredVsReference({ trials, maxAxis }: { trials: Trial[]; maxAxis: number }) {
  return (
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
  );
}

export function ErrorPerTrial({ trials }: { trials: Trial[] }) {
  return (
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
  );
}
