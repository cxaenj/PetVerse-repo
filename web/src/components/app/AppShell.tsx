"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import {
  Activity,
  ClipboardList,
  Cpu,
  Ellipsis,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  Moon,
  Nfc,
  PawPrint,
  Search,
  Sun,
  X,
  type LucideIcon,
} from "lucide-react";
import { BrandMark } from "./BrandMark";
import { cn } from "./cn";
import { THEME_KEY } from "./theme";

type NavItem = { href: string; label: string; short?: string; icon: LucideIcon };

export const NAV: NavItem[] = [
  { href: "/app", label: "Dashboard", short: "Home", icon: LayoutDashboard },
  { href: "/app/live", label: "Live intake", short: "Intake", icon: Activity },
  { href: "/app/pets", label: "Pets", icon: PawPrint },
  { href: "/app/visits", label: "Visits", icon: ClipboardList },
  { href: "/app/tags", label: "Tags", icon: Nfc },
  { href: "/app/device", label: "Device", icon: Cpu },
  { href: "/app/validation", label: "Validation", icon: FlaskConical },
];

/** The first four live in the mobile tab bar; the rest sit behind the "More" button. */
const TAB_COUNT = 4;

type Theme = "light" | "dark";

function readTheme(): Theme {
  if (typeof document === "undefined") return "light";
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

function isActive(pathname: string, href: string) {
  return href === "/app" ? pathname === "/app" : pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * The URL only changes once the next page's server render arrives, so highlighting
 * from `usePathname()` alone leaves a click with no visible response until then.
 * Highlight the clicked section immediately; the real pathname takes over on arrival.
 */
function useOptimisticPath(pathname: string) {
  const [pending, setPending] = useState<string | null>(null);
  useEffect(() => setPending(null), [pathname]);
  const onNavigate = (href: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    // Let new-tab / new-window clicks through untouched.
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (!isActive(pathname, href)) setPending(href);
  };
  return { navPath: pending ?? pathname, onNavigate };
}

type NavProps = { pathname: string; onNavigate: (href: string) => (e: MouseEvent<HTMLAnchorElement>) => void };

const roundBtn =
  "glass glass-press grid size-10 place-items-center rounded-full text-ink hover:text-accent disabled:opacity-50";

function useTheme() {
  const [theme, setTheme] = useState<Theme>("light");
  useEffect(() => setTheme(readTheme()), []);
  const next: Theme = theme === "dark" ? "light" : "dark";
  const apply = () => {
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      /* storage blocked: the choice lasts for this page only */
    }
    setTheme(next);
  };
  /** Swaps the theme with a circular reveal that grows from the clicked control. */
  const toggle = (e?: MouseEvent<HTMLElement>) => {
    const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!doc.startViewTransition || reduce) {
      apply();
      return;
    }
    const rect = e?.currentTarget.getBoundingClientRect();
    const x = rect ? rect.left + rect.width / 2 : innerWidth / 2;
    const y = rect ? rect.top + rect.height / 2 : innerHeight / 2;
    const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const vt = doc.startViewTransition(() => flushSync(apply));
    vt.ready
      .then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
          { duration: 520, easing: "cubic-bezier(0.32, 0.72, 0, 1)", pseudoElement: "::view-transition-new(root)" },
        );
      })
      .catch(() => {
        /* transition skipped: the theme is already applied */
      });
  };
  return { theme, next, toggle };
}

function useSignOut() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const signOut = async () => {
    setBusy(true);
    try {
      await fetch("/api/logout", { method: "POST" });
    } catch {
      /* go to the login page either way */
    }
    router.push("/login");
    router.refresh();
  };
  return { busy, signOut };
}

function ThemeButton() {
  const { theme, next, toggle } = useTheme();
  return (
    <button type="button" aria-label={`Switch to ${next} theme`} title={`Switch to ${next} theme`} onClick={toggle} className={roundBtn}>
      <span key={theme} className="theme-icon grid place-items-center">
        {theme === "dark" ? <Sun size={17} strokeWidth={1.5} /> : <Moon size={17} strokeWidth={1.5} />}
      </span>
    </button>
  );
}

function SignOutButton() {
  const { busy, signOut } = useSignOut();
  return (
    <button type="button" aria-label="Sign out" title="Sign out" disabled={busy} onClick={signOut} className={roundBtn}>
      <LogOut size={17} strokeWidth={1.5} />
    </button>
  );
}

function Wordmark() {
  return (
    <Link href="/app" className="flex items-center gap-2 rounded-sm text-[17px] font-semibold tracking-[-0.02em] text-ink">
      <BrandMark size={28} />
      PetVerse
      <span className="font-normal text-muted">clinic</span>
    </Link>
  );
}

/** Desktop: one glass capsule holding every section, the active one as a solid ink pill. */
function PillNav({ pathname, onNavigate }: NavProps) {
  return (
    <nav aria-label="Main" className="glass hidden rounded-full p-1 lg:block">
      <ul className="flex items-center gap-0.5">
        {NAV.map(({ href, label }) => {
          const active = isActive(pathname, href);
          return (
            <li key={href}>
              <Link
                href={href}
                onClick={onNavigate(href)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "glass-press flex h-9 items-center rounded-full px-4 text-sm whitespace-nowrap",
                  active ? "bg-ink font-medium text-bg" : "text-ink hover:bg-ink/5",
                )}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Mobile/tablet: iOS-style floating tab bar plus a separate round "More" button with a glass sheet. */
function TabBar({ pathname, onNavigate }: NavProps) {
  const [open, setOpen] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const { theme, next, toggle } = useTheme();
  const { busy, signOut } = useSignOut();
  const tabs = NAV.slice(0, TAB_COUNT);
  const rest = NAV.slice(TAB_COUNT);
  const moreActive = rest.some((n) => isActive(pathname, n.href));

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: PointerEvent) => {
      if (sheetRef.current && !sheetRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  return (
    <div
      ref={sheetRef}
      className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(12px,env(safe-area-inset-bottom))] lg:hidden"
    >
      {open ? (
        <div id="more-sheet" className="glass mb-2 ml-auto w-full max-w-[280px] rounded-[26px] p-2">
          <ul className="flex flex-col">
            {rest.map(({ href, label, icon: Icon }) => {
              const active = isActive(pathname, href);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    onClick={onNavigate(href)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "glass-press flex h-11 items-center gap-3 rounded-full px-4 text-[15px]",
                      active ? "bg-ink/8 font-medium text-accent" : "text-ink hover:bg-ink/5",
                    )}
                  >
                    <Icon aria-hidden="true" size={18} strokeWidth={1.6} />
                    {label}
                  </Link>
                </li>
              );
            })}
            <li aria-hidden="true" className="mx-4 my-1 h-px bg-line" />
            <li>
              <button
                type="button"
                onClick={toggle}
                className="glass-press flex h-11 w-full items-center gap-3 rounded-full px-4 text-[15px] text-ink hover:bg-ink/5"
              >
                <span key={theme} className="theme-icon grid place-items-center">
                  {theme === "dark" ? <Sun aria-hidden="true" size={18} strokeWidth={1.6} /> : <Moon aria-hidden="true" size={18} strokeWidth={1.6} />}
                </span>
                {next === "dark" ? "Dark theme" : "Light theme"}
              </button>
            </li>
            <li>
              <button
                type="button"
                disabled={busy}
                onClick={signOut}
                className="glass-press flex h-11 w-full items-center gap-3 rounded-full px-4 text-[15px] text-bad hover:bg-ink/5 disabled:opacity-50"
              >
                <LogOut aria-hidden="true" size={18} strokeWidth={1.6} />
                {busy ? "Signing out" : "Sign out"}
              </button>
            </li>
          </ul>
        </div>
      ) : null}

      <div className="mx-auto flex max-w-[520px] items-end gap-2">
        <nav aria-label="Main" className="glass flex-1 rounded-full p-1">
          <ul className="grid grid-cols-4">
            {tabs.map(({ href, label, short, icon: Icon }) => {
              const active = isActive(pathname, href);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    onClick={onNavigate(href)}
                    aria-current={active ? "page" : undefined}
                    aria-label={label}
                    className={cn(
                      "glass-press flex h-[54px] flex-col items-center justify-center gap-0.5 rounded-full text-[10.5px] font-medium",
                      active ? "bg-ink/8 text-accent" : "text-ink",
                    )}
                  >
                    <Icon aria-hidden="true" size={21} strokeWidth={active ? 2 : 1.6} />
                    {short ?? label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <button
          type="button"
          aria-label={open ? "Close more menu" : "More sections"}
          aria-expanded={open}
          aria-controls="more-sheet"
          onClick={() => setOpen((v) => !v)}
          className={cn(
            "glass glass-press grid size-[62px] shrink-0 place-items-center rounded-full",
            moreActive || open ? "text-accent" : "text-ink",
          )}
        >
          {open ? <X size={22} strokeWidth={1.8} /> : <Ellipsis size={22} strokeWidth={1.8} />}
        </button>
      </div>
    </div>
  );
}

/** Staff app frame: floating glass top bar, pill nav on desktop, iOS tab bar under 1024px. */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "";
  const { navPath, onNavigate } = useOptimisticPath(pathname);

  return (
    <div className="min-h-screen bg-bg text-ink">
      <header className="relative z-30 px-4 pt-3 md:px-8 md:pt-4">
        <div className="mx-auto flex w-full max-w-[1320px] items-center justify-between gap-4">
          <Wordmark />
          <PillNav pathname={navPath} onNavigate={onNavigate} />
          <div className="flex items-center gap-2">
            <Link href="/app/pets" aria-label="Search pets" title="Search pets" className={cn(roundBtn, "hidden sm:grid")}>
              <Search size={17} strokeWidth={1.5} />
            </Link>
            <div className="hidden lg:contents">
              <ThemeButton />
              <SignOutButton />
            </div>
          </div>
        </div>
      </header>

      <main className="min-w-0">
        <div className="mx-auto w-full max-w-[1320px] px-4 pb-32 pt-5 md:px-8 lg:pb-8 lg:pt-6">{children}</div>
      </main>

      <TabBar pathname={navPath} onNavigate={onNavigate} />
    </div>
  );
}
