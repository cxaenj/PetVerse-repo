import type { ReactNode } from "react";
import { cn } from "./cn";

export type StatusTone = "ok" | "warn" | "bad" | "idle" | "info";

const TONE: Record<StatusTone, string> = {
  ok: "text-ok",
  warn: "text-warn-ink",
  bad: "text-bad",
  idle: "text-muted",
  info: "text-info",
};

export type StatusBadgeProps = {
  tone: StatusTone;
  /** The status word. Colour is never the only signal, so this is required. */
  children: ReactNode;
  className?: string;
};

/** A status word with a small flat dot in the tone colour. */
export function StatusBadge({ tone, children, className }: StatusBadgeProps) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-[13px] font-medium leading-5", TONE[tone], className)}>
      <span
        aria-hidden="true"
        className={cn("size-1.5 shrink-0 rounded-full", tone === "idle" ? "border border-current" : "bg-current")}
      />
      {children}
    </span>
  );
}
