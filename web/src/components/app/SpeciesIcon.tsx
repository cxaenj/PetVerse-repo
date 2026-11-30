import { Cat, Dog, PawPrint } from "lucide-react";
import type { Species } from "./SpeciesRuler";

const ICON = { cat: Cat, dog: Dog, other: PawPrint } as const;
const LABEL = { cat: "Cat", dog: "Dog", other: "Other species" } as const;

export type SpeciesIconProps = { species: Species; size?: number; className?: string };

export function SpeciesIcon({ species, size = 16, className }: SpeciesIconProps) {
  const Icon = ICON[species] ?? PawPrint;
  return (
    <Icon
      role="img"
      aria-label={LABEL[species] ?? LABEL.other}
      size={size}
      strokeWidth={1.5}
      className={className ?? "shrink-0 text-muted"}
    />
  );
}
