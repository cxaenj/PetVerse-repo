import Link from "next/link";
import type { MouseEvent } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";

/** "← Pet Profiles  >  Lurie": back arrow on the first crumb, chevrons between, last crumb is the current page. */
export function Breadcrumb({ items }: { items: { label: string; href?: string; onClick?: (e: MouseEvent<HTMLAnchorElement>) => void }[] }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[17px]">
        {items.map((it, i) => (
          <li key={i} className="flex items-center gap-3">
            {i > 0 ? <ChevronRight aria-hidden="true" size={18} strokeWidth={2} className="text-ink/70" /> : null}
            {it.href ? (
              <Link href={it.href} onClick={it.onClick} className="inline-flex items-center gap-2.5 font-medium text-accent hover:underline underline-offset-2">
                {i === 0 ? <ArrowLeft aria-hidden="true" size={20} strokeWidth={2} /> : null}
                {it.label}
              </Link>
            ) : (
              <span aria-current="page" className="text-ink">{it.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
