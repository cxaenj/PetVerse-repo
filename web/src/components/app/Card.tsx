import type { ReactNode } from "react";
import { cn } from "./cn";

export type CardProps = {
  title?: ReactNode;
  /** Small controls on the right of the title row. */
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Set false for edge-to-edge content such as a table. */
  padded?: boolean;
  /** ARIA role forwarded to the root <section>, e.g. "alert". */
  role?: string;
};

/** Flat panel: bg-panel, hairline border, md radius, no shadow. Never nest cards. */
export function Card({ title, actions, children, className, padded = true, role }: CardProps) {
  return (
    <section role={role} className={cn("rounded-md border border-line bg-panel", className)}>
      {title || actions ? (
        <div className="flex min-h-11 items-center justify-between gap-4 border-b border-line px-4">
          {title ? <h2 className="text-sm font-medium text-ink">{title}</h2> : <span />}
          {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      <div className={padded ? "p-4" : undefined}>{children}</div>
    </section>
  );
}
