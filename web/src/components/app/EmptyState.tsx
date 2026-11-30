import type { ReactNode } from "react";
import { Cat, type LucideIcon } from "lucide-react";
import { cn } from "./cn";

export type EmptyStateProps = {
  icon?: LucideIcon;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
};

/** A short, plain empty state: muted icon, one sentence, optional action. */
export function EmptyState({ icon: Icon = Cat, title, children, action, className }: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-center px-6 py-12 text-center", className)}>
      <Icon aria-hidden="true" size={24} strokeWidth={1.5} className="text-muted" />
      <p className="mt-3 text-sm font-medium text-ink">{title}</p>
      {children ? <div className="mt-1 max-w-[44ch] text-sm text-muted">{children}</div> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
