"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmtDate } from "@/components/app";

/** One point per visit: the visit's kept (saved) reading. */
type Point = { id: number; at: string; weight_kg: number };

const TICK = { fontSize: 11, fill: "var(--color-muted)", style: { fontVariantNumeric: "tabular-nums" } } as const;

export function PetWeightChart({ points, name }: { points: Point[]; name: string }) {
  if (points.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-[20px] border border-dashed border-line px-6 text-center text-sm text-muted">
        No kept weights yet. The first saved reading from the scale will show here.
      </div>
    );
  }

  const data = points.map((p) => ({ ...p, label: fmtDate(p.at, false) }));
  const first = points[0];
  const last = points[points.length - 1];

  return (
    <figure className="m-0">
      <div className="h-56 w-full" role="img" aria-label={`Weight of ${name} over ${points.length} ${points.length === 1 ? "visit" : "visits"}, from ${first.weight_kg.toFixed(2)} kg to ${last.weight_kg.toFixed(2)} kg`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
            <CartesianGrid vertical={false} stroke="var(--color-line)" />
            <XAxis dataKey="label" tick={TICK} tickLine={false} axisLine={{ stroke: "var(--color-line)" }} minTickGap={16} />
            <YAxis
              tick={TICK}
              tickLine={false}
              axisLine={false}
              domain={[(min: number) => Math.max(0, Math.floor(min - 0.5)), (max: number) => Math.ceil(max + 0.5)]}
              tickFormatter={(v: number) => `${v} kg`}
              width={52}
            />
            <Tooltip
              formatter={(v) => [`${Number(v).toFixed(2)} kg`, "Weight"]}
              labelFormatter={(_, p) => (p?.[0]?.payload ? fmtDate((p[0].payload as Point).at) : "")}
              cursor={{ stroke: "var(--color-line)" }}
              contentStyle={{
                backgroundColor: "var(--color-panel)",
                borderColor: "var(--color-line)",
                borderRadius: "14px",
                color: "var(--color-ink)",
                fontSize: "12px",
                fontVariantNumeric: "tabular-nums",
              }}
            />
            <Line
              type="monotone"
              dataKey="weight_kg"
              name="Weight"
              stroke="var(--color-accent)"
              strokeWidth={2}
              dot={{ r: 3.5, fill: "var(--color-accent)", strokeWidth: 0 }}
              activeDot={{ r: 5 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
