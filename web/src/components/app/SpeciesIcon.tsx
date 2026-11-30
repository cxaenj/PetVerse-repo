import { Cat, Dog, PawPrint } from "lucide-react";

export type PetSpecies = "cat" | "dog" | "other";

const ICON = { cat: Cat, dog: Dog, other: PawPrint } as const;
const LABEL = { cat: "Cat", dog: "Dog", other: "Other" } as const;

export type SpeciesIconProps = { species: PetSpecies; size?: number; className?: string };

export function SpeciesIcon({ species, size = 16, className }: SpeciesIconProps) {
  const Icon = ICON[species] ?? PawPrint;
  return (
    <Icon
      role="img"
      aria-label={LABEL[species] ?? "Pet"}
      size={size}
      strokeWidth={1.5}
      className={className ?? "shrink-0 text-muted"}
    />
  );
}
