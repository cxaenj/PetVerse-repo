"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/components/app";

export const ADMIN_SECTIONS = [
  { href: "/app/admin/pets", label: "Pets & owners" },
  { href: "/app/admin/tags", label: "Tags" },
  { href: "/app/admin/care", label: "Care schedules" },
  { href: "/app/admin/users", label: "Users" },
  { href: "/app/admin/devices", label: "Devices" },
  { href: "/app/admin/audit", label: "Audit log" },
  { href: "/app/admin/validation", label: "Validation" },
] as const;

/** Pill tabs for the Admin sections; scrolls sideways on narrow screens. */
export function AdminNav() {
  const path = usePathname();
  const items = [{ href: "/app/admin", label: "Overview" }, ...ADMIN_SECTIONS];
  return (
    <nav aria-label="Admin sections" className="-mx-4 mb-6 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
      <ul className="flex w-max gap-1 rounded-full border border-line bg-panel p-1">
        {items.map((it) => {
          const active = it.href === "/app/admin" ? path === "/app/admin" : path === it.href || path.startsWith(`${it.href}/`);
          return (
            <li key={it.href}>
              <Link
                href={it.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-9 items-center whitespace-nowrap rounded-full px-4 text-sm transition-colors duration-150",
                  active ? "bg-accent font-semibold text-accent-ink" : "text-ink hover:bg-surface",
                )}
              >
                {it.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
