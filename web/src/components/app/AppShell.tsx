"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition, type MouseEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import {
  Bell,
  CalendarDays,
  Ellipsis,
  LoaderCircle,
  LogOut,
  Moon,
  MonitorCheck,
  PawPrint,
  ScanLine,
  Search,
  Settings,
  Sun,
  TriangleAlert,
  X,
  type LucideIcon,
} from "lucide-react";
import type { Role } from "@/server/auth";
import { BrandMark } from "./BrandMark";
import { cn } from "./cn";
import { THEME_KEY } from "./theme";

type NavItem = { href: string; label: string; short?: string; icon: LucideIcon; roles?: Role[]; badge?: "flags" };

/** Pages from the Interface Guide. Visit records open from the queue; pet profiles from Pets. */
export const NAV: NavItem[] = [
  { href: "/app/live", label: "Live Intake", short: "Intake", icon: ScanLine },
  { href: "/app/queue", label: "Vet Queue", short: "Queue", icon: MonitorCheck },
  { href: "/app/pets", label: "Pet Profiles", short: "Pets", icon: PawPrint },
  { href: "/app/due", label: "Due List", short: "Due", icon: CalendarDays },
  { href: "/app/flags", label: "Flags", icon: TriangleAlert, badge: "flags" },
  { href: "/app/admin", label: "Admin", icon: Settings, roles: ["admin"] },
];

export type ShellUser = { name: string; role: Role };
const ROLE_LABEL: Record<Role, string> = { assistant: "Assistant", vet: "Veterinarian", admin: "Administrator" };

/** Red count next to a nav label; hidden at zero. */
function NavBadge({ n, className }: { n: number; className?: string }) {
  if (n <= 0) return null;
  return (
    <span className={cn("grid h-5 min-w-5 place-items-center rounded-full bg-bad px-1.5 text-[11px] font-semibold leading-none text-white", className)} data-num>
      <span className="sr-only">, </span>
      {n > 99 ? "99+" : n}
      <span className="sr-only"> open</span>
    </span>
  );
}

/** The first four live in the mobile tab bar; the rest sit behind the "More" button. */
const TAB_COUNT = 4;

type Theme = "light" | "dark";

function readTheme(): Theme {
  if (typeof document === "undefined") return "light";
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

function isActive(pathname: string, href: string) {
  if (href === "/app/queue" && pathname.startsWith("/app/visits/")) return true; // visit records open from the queue
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * The URL only changes once the next page's server render arrives, so highlighting
 * from `usePathname()` alone leaves a click with no visible response until then.
 *
 * The clicked section is highlighted with `useOptimistic` inside the same transition
 * as `router.push`. React keeps the optimistic value only while that navigation is
 * pending: it switches to the real pathname when the page commits, and reverts on
 * its own if the navigation is superseded or fails. It can never get stuck pointing
 * at a page that did not load.
 */
function useOptimisticPath(pathname: string) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [navPath, setNavPath] = useOptimistic(pathname);
  const onNavigate = (href: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    // New-tab / new-window clicks keep the browser's default behaviour.
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (isActive(pathname, href) && pathname === href) return;
    startTransition(() => {
      setNavPath(href);
      router.push(href);
    });
  };
  return { navPath, onNavigate };
}

type NavProps = {
  pathname: string;
  onNavigate: (href: string) => (e: MouseEvent<HTMLAnchorElement>) => void;
  nav: NavItem[];
  user: ShellUser;
  openFlags: number;
};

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

function Wordmark() {
  return (
    <Link href="/app" className="flex items-center gap-2 rounded-sm text-[19px] font-bold tracking-[-0.02em] text-ink">
      <BrandMark size={28} />
      PetVerse
    </Link>
  );
}

/** "Front desk" -> "FD": a monogram identifies the account at a glance, unlike a generic person icon. */
function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

/** Desktop: solid teal sidebar with the logo, every section, and the signed-in person at the bottom. */
function Sidebar({ pathname, onNavigate, nav, user, openFlags }: NavProps) {
  return (
    <aside className="fixed inset-y-3 left-3 z-30 hidden w-[248px] flex-col rounded-[28px] bg-side px-3 pb-3 pt-7 text-side-ink shadow-[var(--card-shadow)] lg:flex">
      <div className="px-4 pb-8">
        <Link href="/app" className="flex items-center gap-3 rounded-sm">
          <BrandMark size={34} tone="inverse" />
          <span className="text-[23px] font-bold tracking-[-0.02em]">PetVerse</span>
        </Link>
      </div>

      <nav aria-label="Main" className="flex-1">
        <ul className="flex flex-col gap-1.5">
          {nav.map(({ href, label, icon: Icon, badge }) => {
            const active = isActive(pathname, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  onClick={onNavigate(href)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "glass-press flex h-[52px] items-center gap-3.5 rounded-full px-5 text-[16px]",
                    active ? "bg-side-active font-semibold text-side-active-ink" : "text-side-ink hover:bg-white/10",
                  )}
                >
                  <Icon aria-hidden="true" size={22} strokeWidth={active ? 2 : 1.7} />
                  <span className="flex-1">{label}</span>
                  {badge === "flags" ? <NavBadge n={openFlags} /> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <AccountMenu user={user} />
    </aside>
  );
}

/**
 * Sidebar footer: who is signed in, with theme and sign out always visible.
 * No hidden menu: both actions are one click and labelled, so nobody hunts for "Sign out".
 */
function AccountMenu({ user }: { user: ShellUser }) {
  const { theme, next, toggle } = useTheme();
  const { busy, signOut } = useSignOut();
  const action =
    "glass-press flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-full border border-white/12 px-3 text-[14px] font-medium hover:bg-white/10 disabled:opacity-50";

  return (
    <section aria-label="Your account" className="mt-4 border-t border-white/12 pt-4">
      <div className="flex items-center gap-3 px-2 pb-3">
        <span
          aria-hidden="true"
          className="grid size-11 shrink-0 place-items-center rounded-full bg-side-active text-[14px] font-bold tracking-[0.02em] text-side-active-ink"
        >
          {initials(user.name)}
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-[15px] font-semibold">{user.name}</span>
          <span className="mt-0.5 block text-[12.5px] text-side-muted">{ROLE_LABEL[user.role]}</span>
        </span>
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={toggle} aria-label={`Switch to ${next} theme`} className={action}>
          <span key={theme} className="theme-icon grid place-items-center">
            {theme === "dark" ? <Sun aria-hidden="true" size={15} strokeWidth={1.8} /> : <Moon aria-hidden="true" size={15} strokeWidth={1.8} />}
          </span>
          {next === "dark" ? "Dark" : "Light"}
        </button>
        <button type="button" onClick={signOut} disabled={busy} aria-busy={busy || undefined} className={action}>
          {/* Busy shows as a spinner; the label stays "Sign out" so the button keeps its width. */}
          {busy ? <LoaderCircle aria-hidden="true" size={15} strokeWidth={1.8} className="motion-safe:animate-spin" /> : <LogOut aria-hidden="true" size={15} strokeWidth={1.8} />}
          Sign out
        </button>
      </div>
    </section>
  );
}

/** Desktop top-right corner: the flags bell. */
function TopBar({ openFlags }: { openFlags: number }) {
  return (
    <div className="absolute right-6 top-6 z-20 hidden lg:flex xl:right-8">
      <Link
        href="/app/flags"
        aria-label={openFlags > 0 ? `Flags, ${openFlags} open` : "Flags"}
        title="Flags"
        className="glass-press relative grid size-11 place-items-center rounded-full text-ink hover:bg-ink/6"
      >
        <Bell aria-hidden="true" size={26} strokeWidth={1.7} />
        {openFlags > 0 ? <span aria-hidden="true" className="absolute right-2 top-1.5 size-2.5 rounded-full bg-bad ring-2 ring-bg" /> : null}
      </Link>
    </div>
  );
}

/** Flat mint waves in the corners of the page (solid fills, no gradients). Decorative only. */
function Waves() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-0 overflow-hidden lg:left-[272px]">
      <svg viewBox="0 0 400 160" className="absolute -left-4 -top-2 hidden w-[340px] lg:block" preserveAspectRatio="none">
        <path d="M0 0H400C330 20 300 70 220 70 150 70 90 40 0 120Z" className="fill-wave" />
      </svg>
      <svg viewBox="0 0 800 200" className="absolute -bottom-1 right-0 w-[min(900px,80vw)]" preserveAspectRatio="none">
        <path d="M800 0C700 90 560 120 420 130 280 140 150 150 0 200H800Z" className="fill-wave" />
      </svg>
    </div>
  );
}

/** Mobile/tablet: iOS-style floating tab bar plus a separate round "More" button with a glass sheet. */
function TabBar({ pathname, onNavigate, nav, user, openFlags }: NavProps) {
  const [open, setOpen] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const { theme, next, toggle } = useTheme();
  const { busy, signOut } = useSignOut();
  const tabs = nav.slice(0, TAB_COUNT);
  const rest = nav.slice(TAB_COUNT);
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
          <p className="px-4 pb-1 pt-2 text-xs text-muted">
            {user.name} · {ROLE_LABEL[user.role]}
          </p>
          <ul className="flex flex-col">
            {rest.map(({ href, label, icon: Icon, badge }) => {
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
                    <span className="flex-1">{label}</span>
                    {badge === "flags" ? <NavBadge n={openFlags} /> : null}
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
                aria-busy={busy || undefined}
                onClick={signOut}
                className="glass-press flex h-11 w-full items-center gap-3 rounded-full px-4 text-[15px] text-bad hover:bg-ink/5 disabled:opacity-50"
              >
                {busy ? <LoaderCircle aria-hidden="true" size={18} strokeWidth={1.6} className="motion-safe:animate-spin" /> : <LogOut aria-hidden="true" size={18} strokeWidth={1.6} />}
                Sign out
              </button>
            </li>
          </ul>
        </div>
      ) : null}

      <div className="mx-auto flex max-w-[520px] items-end gap-2">
        <nav aria-label="Main" className="glass flex-1 rounded-full p-1">
          <ul className="grid grid-cols-4">
            {tabs.map(({ href, label, short, icon: Icon, badge }) => {
              const active = isActive(pathname, href);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    onClick={onNavigate(href)}
                    aria-current={active ? "page" : undefined}
                    aria-label={label}
                    className={cn(
                      "glass-press relative flex h-[54px] flex-col items-center justify-center gap-0.5 rounded-full text-[10.5px] font-medium",
                      active ? "bg-ink/8 text-accent" : "text-ink",
                    )}
                  >
                    {badge === "flags" ? <NavBadge n={openFlags} className="absolute right-[18%] top-1" /> : null}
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

/** Staff app frame: teal sidebar (account menu at its foot) + flags bell on desktop; top bar + iOS tab bar under 1024px. */
export function AppShell({ children, user, openFlags }: { children: ReactNode; user: ShellUser; openFlags: number }) {
  const pathname = usePathname() ?? "";
  const { navPath, onNavigate } = useOptimisticPath(pathname);
  const nav = NAV.filter((n) => !n.roles || n.roles.includes(user.role));
  const navProps = { onNavigate, nav, user, openFlags };

  return (
    <div className="min-h-screen bg-bg text-ink">
      <Waves />
      <Sidebar pathname={navPath} {...navProps} />

      <header className="relative z-30 px-4 pt-3 md:px-8 md:pt-4 lg:hidden">
        <div className="flex items-center justify-between gap-4">
          <Wordmark />
          <div className="flex items-center gap-2">
            <Link href="/app/pets" aria-label="Search pets" title="Search pets" className={cn(roundBtn, "hidden sm:grid")}>
              <Search size={17} strokeWidth={1.5} />
            </Link>
            <Link href="/app/flags" aria-label={openFlags > 0 ? `Flags, ${openFlags} open` : "Flags"} title="Flags" className={cn(roundBtn, "relative")}>
              <Bell size={18} strokeWidth={1.6} />
              {openFlags > 0 ? <span aria-hidden="true" className="absolute right-2 top-2 size-2 rounded-full bg-bad" /> : null}
            </Link>
          </div>
        </div>
      </header>

      <main className="app-main relative z-10 min-w-0 lg:pl-[272px]">
        <div className="relative mx-auto w-full max-w-[1360px] px-4 pb-32 pt-5 md:px-8 lg:px-10 lg:pb-12 lg:pt-7">
          <TopBar openFlags={openFlags} />
          {children}
        </div>
      </main>

      <TabBar pathname={navPath} {...navProps} />
    </div>
  );
}
