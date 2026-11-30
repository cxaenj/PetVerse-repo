import { cn } from "./cn";

export type Species = "cat" | "dog" | "other";

export type SpeciesRulerProps = {
  species: Species;
  weightKg: number | null;
  className?: string;
};

type Scale = { max: number; step: number; labelEvery: number; name: string };

export function rulerScale(species: Species): Scale {
  return species === "cat"
    ? { max: 10, step: 0.5, labelEvery: 2, name: "Cat scale 0–10 kg" }
    : { max: 50, step: 2.5, labelEvery: 10, name: "Dog scale 0–50 kg" };
}

/** Horizontal weight ruler sized for the pet's species, with a flat teal marker at the weight. */
export function SpeciesRuler({ species, weightKg, className }: SpeciesRulerProps) {
  const scale = rulerScale(species);
  const ticks: number[] = [];
  for (let v = 0; v <= scale.max + 1e-9; v += scale.step) ticks.push(Math.round(v * 100) / 100);
  const hasWeight = weightKg !== null && Number.isFinite(weightKg);
  const over = hasWeight && (weightKg as number) > scale.max;
  const pct = hasWeight ? (Math.max(0, Math.min(scale.max, weightKg as number)) / scale.max) * 100 : 0;
  const aria = hasWeight ? `${scale.name}, marker at ${(weightKg as number).toFixed(2)} kg` : `${scale.name}, no weight`;

  return (
    <figure className={cn("w-full", className)}>
      <figcaption className="mb-2 flex items-baseline justify-between text-xs text-muted">
        <span>{scale.name}</span>
        {over ? <span className="text-warn">Above scale</span> : null}
      </figcaption>
      <div role="img" aria-label={aria} className="relative mx-2 h-9">
        <div className="absolute inset-x-0 top-0 h-px bg-line" />
        {ticks.map((t) => {
          const major = Math.abs(t / scale.labelEvery - Math.round(t / scale.labelEvery)) < 1e-6;
          const whole = Math.abs(t - Math.round(t)) < 1e-6;
          return (
            <span
              key={t}
              aria-hidden="true"
              className={cn(
                "absolute top-0 w-px -translate-x-1/2",
                major ? "h-3 bg-muted" : whole ? "h-2 bg-muted/60" : "h-1.5 bg-muted/40",
              )}
              style={{ left: `${(t / scale.max) * 100}%` }}
            />
          );
        })}
        {ticks
          .filter((t) => Math.abs(t / scale.labelEvery - Math.round(t / scale.labelEvery)) < 1e-6)
          .map((t) => (
            <span
              key={`l${t}`}
              aria-hidden="true"
              data-num
              className="absolute top-4 -translate-x-1/2 text-[11px] leading-none text-muted tabular-nums"
              style={{ left: `${(t / scale.max) * 100}%` }}
            >
              {t}
            </span>
          ))}
        {hasWeight ? (
          <span
            aria-hidden="true"
            className="absolute -top-1.5 h-5 w-0.5 -translate-x-1/2 rounded-full bg-accent transition-[left] duration-200"
            style={{ left: `${pct}%` }}
          />
        ) : null}
      </div>
    </figure>
  );
}
