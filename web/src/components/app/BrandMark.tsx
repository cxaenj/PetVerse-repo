import { cn } from "./cn";

/** The ear-notch mark, filled with the current accent so it follows the theme. */
export function BrandMark({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      fillRule="evenodd"
      className={cn("shrink-0 fill-accent", className)}
    >
      <path d="M3 2 9 7h6l6-5v16a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V2Zm5 13.5a1 1 0 0 0 0 2h8a1 1 0 0 0 0-2H8Z" />
    </svg>
  );
}
