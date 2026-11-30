import { cn } from "./cn";

export type PawGlyphProps = {
  /** Consecutive steady samples, 0 to 8. */
  count: number;
  stable: boolean;
  size?: number;
  /** Show the status words next to the glyph. */
  withLabel?: boolean;
  className?: string;
};

// Four toe pads in an arc above the main pad (24 x 24 grid).
const TOES = [
  { cx: 4.6, cy: 10.4, rot: -32 },
  { cx: 8.7, cy: 5.6, rot: -12 },
  { cx: 15.3, cy: 5.6, rot: 12 },
  { cx: 19.4, cy: 10.4, rot: 32 },
];
const MAIN_PAD =
  "M12 11.6c-2.9 0-6 2.9-6 5.8 0 1.8 1.3 2.9 3 2.9 1.1 0 2-.6 3-.6s1.9.6 3 .6c1.7 0 3-1.1 3-2.9 0-2.9-3.1-5.8-6-5.8Z";

export function pawLabel(count: number, stable: boolean): string {
  if (stable) return "Ready to save";
  const n = Math.max(0, Math.min(8, Math.round(count)));
  return `Steady, ${n} of 8 samples`;
}

/** Paw-pad stability glyph: toes fill as samples settle, the main pad fills when stable. */
export function PawGlyph({ count, stable, size = 24, withLabel = false, className }: PawGlyphProps) {
  const n = Math.max(0, Math.min(8, Math.round(count)));
  const filledToes = stable ? 4 : Math.floor(n / 2);
  const label = pawLabel(n, stable);
  const on = "fill-accent";
  const off = "fill-none stroke-muted/70";

  const svg = (
    <svg
      role="img"
      aria-label={label}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className="shrink-0"
    >
      {TOES.map((t, i) => (
        <ellipse
          key={i}
          cx={t.cx}
          cy={t.cy}
          rx={1.9}
          ry={2.45}
          transform={`rotate(${t.rot} ${t.cx} ${t.cy})`}
          strokeWidth={1.2}
          className={cn("transition-colors duration-150", i < filledToes ? on : off)}
        />
      ))}
      <path d={MAIN_PAD} strokeWidth={1.2} className={cn("transition-colors duration-150", stable ? on : off)} />
    </svg>
  );

  if (!withLabel) return <span className={cn("inline-flex", className)}>{svg}</span>;
  return (
    <span className={cn("inline-flex items-center gap-2 text-sm", className)}>
      {svg}
      <span aria-hidden="true" className={stable ? "font-medium text-ink" : "text-muted"}>
        {stable ? (
          "Ready to save"
        ) : (
          <>
            Steady, <span data-num>{n}</span> of 8 samples
          </>
        )}
      </span>
    </span>
  );
}
