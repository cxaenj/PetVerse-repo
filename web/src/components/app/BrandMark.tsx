import { useId } from "react";
import { cn } from "./cn";

export const CAT_PATH =
  "M66 40 110 82Q135 74 160 82L205 44 203 104C215 140 208 180 184 205H236V262C262 258 300 268 300 296 300 312 292 322 282 326H60C66 272 80 232 102 206 68 190 54 150 62 112Z";
export const DOG_PATH =
  "M246 252V118C246 88 264 72 294 72 328 72 350 82 362 94L430 90C446 90 454 100 454 114 454 130 444 140 428 140L400 141C384 140 372 152 372 170 372 222 388 272 396 326H290C304 320 310 308 310 296 310 270 284 250 246 252Z";
export const EAR_PATH = "M318 100V166C318 182 310 193 297 198";

/**
 * PetVerse mark: a cat and a dog joined by a puzzle piece (same drawing as public/brand/mark.svg).
 * Cat in ink, dog in muted, so both follow the light/dark theme. `size` is the height; width is ~1.34x.
 */
const TONES = {
  plain: ["fill-ink", "fill-muted"],
  /** White on the teal sidebar. */
  inverse: ["fill-side-ink", "fill-side-muted"],
  /** Teal, for the login page. */
  brand: ["fill-accent", "fill-[color:var(--color-avatar)]"],
} as const;

export function BrandMark({ size = 20, className, tone = "plain" }: { size?: number; className?: string; tone?: keyof typeof TONES }) {
  const [cat, dog] = TONES[tone];
  const ear = `ear-${useId().replace(/:/g, "")}`;
  return (
    <svg
      width={Math.round(size * 1.34)}
      height={size}
      viewBox="56 36 402 294"
      aria-hidden="true"
      className={cn("shrink-0", className)}
    >
      <defs>
        <mask id={ear}>
          <rect x="0" y="0" width="520" height="400" fill="#fff" />
          <path d={EAR_PATH} fill="none" stroke="#000" strokeWidth="9" strokeLinecap="round" />
        </mask>
      </defs>
      <path d={CAT_PATH} className={cat} />
      <path d={DOG_PATH} className={dog} mask={`url(#${ear})`} />
    </svg>
  );
}
