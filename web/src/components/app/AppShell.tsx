"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  Activity,
  ClipboardList,
  Cpu,
  FlaskConical,
  LogOut,
  Menu,
  Moon,
  Nfc,
  PawPrint,
  Sun,
  X,
  type LucideIcon,
} from "lucide-react";
import { BrandMark } from "./BrandMark";
import { cn } from "./cn";
import { THEME_KEY } from "./theme";

type NavItem = { href: string; label: string; icon: LucideIcon };

export const NAV: NavItem[] = [
  { href: "/app/live", label: "Live intake", icon: Activity },
  { href: "/app/pets", label: "Pets", icon: PawPrint },
  { href: "/app/visits", label: "Visits", icon: ClipboardList },
  { href: "/app/tags", label: "Tags", icon: Nfc },
  { href: "/app/device", label: "Device", icon: Cpu },
  { href: "/app/validation", label: "Validation", icon: FlaskConical },
];

type Theme = "light" | "dark";

function readTheme(): Theme {
  if (typeof document === "undefined") return "light";
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

function NavLinks({ pathname, onNavigate, roomy = false }: { pathname: string; onNavigate?: () => void; roomy?: boolean }) {
  return (
    <ul className="flex flex-col gap-px">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <li key={href}>
            <Link
              href={href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex items-center gap-2.5 rounded-sm pl-3 pr-2 transition-colors duration-150",
                roomy ? "h-11 text-[15px]" : "h-8 text-sm",
                active ? "font-medium text-ink" : "text-muted hover:bg-surface hover:text-ink",
              )}
            >
              <span
                aria-hidden="true"
                className={cn("absolute inset-y-1.5 left-0 w-0.5 rounded-full", active ? "bg-accent" : "bg-transparent")}
              />
              <Icon aria-hidden="true" size={16} strokeWidth={1.5} className={active ? "text-accent" : undefined} />
              {label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("light");
  useEffect(() => setTheme(readTheme()), []);
  const next: Theme = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      onClick={() => {
        document.documentElement.setAttribute("data-theme", next);
        try {
          localStorage.setItem(THEME_KEY, next);
        } catch {
          /* storage blocked: the choice lasts for this page only */
        }
        setTheme(next);
      }}
      className="grid size-8 place-items-center rounded-sm text-muted transition-colors duration-150 hover:bg-surface hover:text-ink"
    >
      {theme === "dark" ? <Sun size={16} strokeWidth={1.5} /> : <Moon size={16} strokeWidth={1.5} />}
    </button>
  );
}

function SignOut() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await fetch("/api/logout", { method: "POST" });
        } catch {
          /* go to the login page either way */
        }
        router.push("/login");
        router.refresh();
      }}
      className="flex h-8 items-center gap-2 rounded-sm px-2 text-sm text-muted transition-colors duration-150 hover:bg-surface hover:text-ink disabled:opacity-50"
    >
      <LogOut aria-hidden="true" size={16} strokeWidth={1.5} />
      {busy ? "Signing out" : "Sign out"}
    </button>
  );
}

function Footer() {
  return (
    <div className="flex flex-col gap-1 border-t border-line pt-3">
      <Link
        href="/app/device"
        className="flex h-8 items-center gap-2.5 rounded-sm px-3 text-[13px] text-muted transition-colors duration-150 hover:bg-surface hover:text-ink"
      >
        <span aria-hidden="true" className="size-1.5 rounded-full border border-current" />
        Device status
      </Link>
      <div className="flex items-center justify-between pl-1">
        <SignOut />
        <ThemeToggle />
      </div>
    </div>
  );
}

function Wordmark() {
  return (
    <Link href="/app/live" className="flex items-center gap-2 rounded-sm text-[15px] font-semibold tracking-[-0.01em] text-ink">
      <BrandMark size={20} />
      PetVerse
    </Link>
  );
}

/** Staff app frame: 232px sidebar on desktop, top bar with a full-screen menu under 768px. */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "";
  const [open, setOpen] = useState(false);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <div className="min-h-screen bg-bg text-ink md:grid md:grid-cols-[232px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-screen flex-col border-r border-line px-3 pb-3 pt-4 md:flex">
        <div className="mb-5 px-2">
          <Wordmark />
        </div>
        <nav aria-label="Main" className="flex-1">
          <NavLinks pathname={pathname} />
        </nav>
        <Footer />
      </aside>

      <header className="sticky top-0 z-30 flex h-12 items-center justify-between border-b border-line bg-bg px-4 md:hidden">
        <Wordmark />
        <button
          type="button"
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          aria-controls="mobile-menu"
          onClick={() => setOpen((v) => !v)}
          className="-mr-2 grid size-9 place-items-center rounded-sm text-ink hover:bg-surface"
        >
          {open ? <X size={18} strokeWidth={1.5} /> : <Menu size={18} strokeWidth={1.5} />}
        </button>
      </header>
      {open ? (
        <div id="mobile-menu" className="fixed inset-x-0 bottom-0 top-12 z-20 flex flex-col bg-bg px-3 pb-4 pt-3 md:hidden">
          <nav aria-label="Main" className="flex-1">
            <NavLinks pathname={pathname} onNavigate={() => setOpen(false)} roomy />
          </nav>
          <Footer />
        </div>
      ) : null}

      <main className="min-w-0">
        <div className="mx-auto w-full max-w-[1200px] px-4 py-5 md:px-8 md:py-6">{children}</div>
      </main>
    </div>
  );
}
