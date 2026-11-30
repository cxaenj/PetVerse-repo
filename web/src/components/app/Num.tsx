import { cn } from "./cn";

export type NumProps = {
  value: number | null | undefined;
  unit?: string;
  digits?: number;
  className?: string;
};

/** A tabular number with an optional unit. Null renders a muted em dash. */
export function Num({ value, unit, digits = 2, className }: NumProps) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return (
      <span data-num className={cn("tabular-nums text-muted", className)} aria-label="No value">
        —
      </span>
    );
  }
  return (
    <span data-num className={cn("tabular-nums whitespace-nowrap", className)}>
      {value < 0 && Number(value.toFixed(digits)) !== 0 ? `\u2212${Math.abs(value).toFixed(digits)}` : Math.abs(value).toFixed(digits)}
      {unit ? <span className="text-[0.72em] font-normal text-muted">{" "}{unit}</span> : null}
    </span>
  );
}
