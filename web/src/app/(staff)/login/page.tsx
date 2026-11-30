import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { STAFF_COOKIE, verifyStaffToken } from "@/server/auth";
import { BrandMark } from "@/components/app/BrandMark";
import { Cat, Lock, Wifi } from "lucide-react";
import LoginForm from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };

/** Only same-site relative paths are allowed as a post-login target. */
function safeNext(raw: string | string[] | undefined): string {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return v && v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") ? v : "/app";
}

/**
 * Inline SVG clipPath with organic notched/stepped corners.
 * Top-left: inward-curving stepped notch.
 * Top-right: rounded.
 * Bottom-left: rounded.
 * Bottom-right: inward-curving stepped notch.
 * Uses objectBoundingBox units so it scales to any container size.
 */
function HeroClipDef() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true">
      <defs>
        <clipPath id="hero-clip" clipPathUnits="objectBoundingBox">
          <path
            d={[
              // Start at top-left notch area
              "M 0.08 0",
              // top edge to top-right rounded corner
              "L 0.92 0",
              "Q 1 0, 1 0.06",
              // right edge down to bottom-right notch
              "L 1 0.84",
              "Q 1 0.88, 0.96 0.9",
              "L 0.94 0.9",
              "Q 0.92 0.9, 0.92 0.92",
              "L 0.92 0.94",
              "Q 0.92 1, 0.86 1",
              // bottom edge to bottom-left rounded corner
              "L 0.08 1",
              "Q 0 1, 0 0.94",
              // left edge up to top-left notch
              "L 0 0.16",
              "Q 0 0.12, 0.04 0.1",
              "L 0.06 0.1",
              "Q 0.08 0.1, 0.08 0.08",
              "L 0.08 0.06",
              "Q 0.08 0, 0.14 0",
              "Z",
            ].join(" ")}
          />
        </clipPath>
      </defs>
    </svg>
  );
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { next } = await searchParams;
  const target = safeNext(next);
  const token = (await cookies()).get(STAFF_COOKIE)?.value;
  if (await verifyStaffToken(token)) {
    redirect(target);
  }
  return (
    <main className="fixed inset-0 flex flex-col overflow-hidden bg-bg lg:flex-row-reverse">
      <HeroClipDef />

      {/* ── Form (right on desktop) ── */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 lg:w-1/2 lg:flex-none lg:px-16">
        {/* Top bar */}
        <header className="flex shrink-0 items-center justify-between py-4 lg:py-5">
          <div className="flex items-center gap-2.5">
            <BrandMark size={24} />
            <span className="text-base font-semibold tracking-tight text-ink">PetVerse</span>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-xs font-medium text-muted">
            <Lock size={12} strokeWidth={1.75} aria-hidden="true" />
            Staff only
          </span>
        </header>

        {/* Centre: form + what's inside */}
        <div className="flex flex-1 flex-col items-center justify-center py-4">
          <div className="w-full max-w-sm">
            <p className="mb-3 inline-flex items-center gap-2 text-xs font-medium uppercase tracking-[0.08em] text-accent">
              <Cat size={14} strokeWidth={1.75} aria-hidden="true" />
              Clinic intake desk
            </p>
            <h1 className="mb-1.5 text-2xl font-semibold text-ink">Welcome back</h1>
            <p className="mb-7 text-sm text-muted">
              Enter the clinic passcode to open the dashboard.
            </p>

            <LoginForm next={target} />

            <p className="mt-4 text-[13px] leading-relaxed text-muted">
              Forgot the passcode? Ask the clinic lead. It is set on the laptop running PetVerse.
            </p>

          </div>
        </div>

        {/* Footer */}
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 py-5 text-xs text-muted lg:py-6">
          <span className="inline-flex items-center gap-1.5">
            <Wifi size={13} strokeWidth={1.75} aria-hidden="true" />
            Works on the clinic&apos;s local network
          </span>
          <span>&copy; {new Date().getFullYear()} PetVerse &middot; CvSU Imus</span>
        </footer>
      </div>

      {/* ── Hero image with notched clip (left on desktop) ── */}
      <div className="hidden min-h-0 p-4 lg:flex lg:w-1/2">
        <div className="relative h-full w-full overflow-hidden" style={{ clipPath: "url(#hero-clip)" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/login-hero.png"
            alt="Veterinary clinic dashboard showing patient records"
            className="absolute inset-0 h-full w-full object-cover"
          />
          {/* Dark scrim overlay — solid colour, no gradient */}
          <div className="absolute inset-0 bg-ink/40" />
          {/* Overlay copy */}
          <div className="absolute bottom-8 left-8 max-w-xs xl:bottom-12 xl:left-12">
            <p className="text-base font-medium leading-relaxed text-panel">
              Monitor vitals, weigh-ins, and clinic visits in real time.
            </p>
          </div>
        </div>
      </div>

      {/* ── Mobile hero banner (below form, in flow) ── */}
      <div className="h-28 shrink-0 px-4 pb-4 sm:h-36 lg:hidden">
        <div className="relative h-full overflow-hidden rounded-md">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/login-hero.png"
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-ink/50" />
          <p className="absolute bottom-4 left-4 right-4 text-xs font-medium text-panel">
            Monitor vitals, weigh-ins, and clinic visits in real time.
          </p>
        </div>
      </div>
    </main>
  );
}
