import type { ReactNode } from "react";
import { cn } from "./cn";

export type PageHeaderProps = {
  title: ReactNode;
  description?: ReactNode;
  /** At most one primary action; others should be secondary or ghost. */
  actions?: ReactNode;
  className?: string;
};

/**
 * Bold page title with a one-line subtitle. On desktop the right side is kept clear for the
 * notification bell and account menu that AppShell pins to the top-right corner.
 */
export function PageHeader({ title, description, actions, className }: PageHeaderProps) {
  return (
    <header className={cn("mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 lg:min-h-[72px] lg:pr-[300px]", className)}>
      <div className="min-w-0">
        <h1 className="text-[32px] font-bold leading-[1.05] tracking-[-0.03em] text-ink md:text-[40px]">{title}</h1>
        {description ? <div className="mt-2 max-w-[65ch] text-[16px] text-ink/70">{description}</div> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </header>
  );
}
