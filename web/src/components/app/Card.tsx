import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "./cn";

export type CardProps = {
  title?: ReactNode;
  /** Teal icon before the title, as in the Interface Guide section headers. */
  icon?: LucideIcon;
  /** Icon colour override, e.g. "text-bad" for Open flags. */
  iconClassName?: string;
  /** Small line under the title. */
  subtitle?: ReactNode;
  /** Count bubble after the title. */
  count?: number;
  countTone?: "bad" | "idle";
  /** Small controls on the right of the title row. */
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Extra classes for the body wrapper, e.g. "flex-1" to fill a stretched card. */
  bodyClassName?: string;
  /** Set false for edge-to-edge content such as a table. */
  padded?: boolean;
  /** ARIA role forwarded to the root <section>, e.g. "alert". */
  role?: string;
};

/** White panel with a soft lift. Never nest cards. */
export function Card({ title, icon: Icon, iconClassName, subtitle, count, countTone = "idle", actions, children, className, bodyClassName, padded = true, role }: CardProps) {
  return (
    <section
      role={role}
      className={cn("rounded-[24px] border border-line bg-panel shadow-[var(--card-shadow)]", !padded && "overflow-hidden", className)}
    >
      {title || actions ? (
        <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 pb-3 pt-4">
          {title ? (
            <div className="flex min-w-0 items-center gap-3">
              {Icon ? <Icon aria-hidden="true" size={22} strokeWidth={1.9} className={cn("shrink-0 text-accent", iconClassName)} /> : null}
              <div className="min-w-0">
                <h2 className="flex items-center gap-2.5 text-[18px] font-semibold tracking-[-0.01em] text-ink">
                  {title}
                  {count !== undefined ? (
                    <span
                      data-num
                      className={cn(
                        "grid h-6 min-w-6 place-items-center rounded-full px-2 text-[13px] font-semibold",
                        countTone === "bad" ? "bg-bad text-white" : "border border-line bg-surface text-ink",
                      )}
                    >
                      {count}
                    </span>
                  ) : null}
                </h2>
                {subtitle ? <p className="mt-0.5 text-[13px] text-muted">{subtitle}</p> : null}
              </div>
            </div>
          ) : (
            <span />
          )}
          {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      <div className={cn(padded && (title || actions ? "px-5 pb-5 pt-1" : "p-5"), bodyClassName)}>{children}</div>
    </section>
  );
}
