"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Point = {
  id: string;
  date: string;
  weight_kg: number;
};

export function PetWeightChart({ points }: { points: Point[] }) {
  if (points.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-md border border-dashed border-line text-sm text-muted">
        No recorded weights yet.
      </div>
    );
  }

  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--color-line)" />
          <XAxis dataKey="date" tick={{ fontSize: 11, fill: "var(--color-muted)" }} />
          <YAxis
            tick={{ fontSize: 11, fill: "var(--color-muted)" }}
            unit=" kg"
            domain={["auto", "auto"]}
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
          <Line
            type="monotone"
            dataKey="weight_kg"
            name="Weight (kg)"
            stroke="var(--color-accent)"
            strokeWidth={2}
            dot={{ r: 3, fill: "var(--color-accent)" }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
