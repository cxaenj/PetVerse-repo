import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { STAFF_COOKIE, homeFor, readSessionToken } from "@/server/auth";
import { DEFAULT_USERS, quickLoginEnabled, userForSession } from "@/server/users";
import { PawPrint } from "lucide-react";
import { BrandMark, CAT_PATH } from "@/components/app/BrandMark";
import LoginForm from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };

/** Only same-site relative paths are allowed as a post-login target. */
function safeNext(raw: string | string[] | undefined): string | null {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return v && v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") ? v : null;
}

/** Round chip for the avatar stack: the cat from the brand mark, or a paw print. */
function SpeciesDot({ kind }: { kind: "cat" | "paw" }) {
  return (
    <span className="grid size-11 place-items-center overflow-hidden rounded-full bg-side-active text-side-active-ink ring-[3px] ring-side">
      {kind === "cat" ? (
        <svg viewBox="50 36 260 296" className="h-7 w-7" aria-hidden="true">
          <path d={CAT_PATH} className="fill-side-active-ink" />
        </svg>
      ) : (
        <PawPrint aria-hidden="true" size={20} strokeWidth={2} />
      )}
    </span>
  );
}

/** Right half: solid teal brand panel with a large flat mark, two flat diagonal bands and a notched feature card. */
function BrandPanel() {
  return (
    <aside className="relative hidden overflow-hidden rounded-[36px] bg-side text-side-ink lg:flex lg:flex-col lg:justify-end">
      {/* Decoration: flat shapes only, no gradients. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <span className="absolute -right-24 top-24 h-10 w-[640px] -rotate-45 bg-white/[0.07]" />
        <span className="absolute -right-10 top-48 h-3 w-[520px] -rotate-45 bg-white/[0.12]" />
        <BrandMark size={260} tone="inverse" className="absolute left-1/2 top-[9%] -translate-x-1/2 opacity-[0.16]" />
      </div>

      <div className="relative px-12 pb-10 xl:px-16">
        <p className="text-[17px] font-semibold text-side-muted">PetVerse</p>
        <h2 className="mt-3 text-[38px] font-bold leading-[1.1] tracking-[-0.025em] xl:text-[44px]">Welcome to PetVerse</h2>
        <p className="mt-4 max-w-[440px] text-[15px] leading-relaxed text-side-muted">
          Intake for the clinic in one place: scan a pet&apos;s tag, weigh them on the scale, and their record is ready before the vet walks in.
        </p>
        <p className="mt-5 text-[15px] font-medium">
          Runs on the clinic&apos;s own network, no internet needed
        </p>
      </div>

      <div className="relative mx-8 mb-8 rounded-[30px] bg-white/[0.09] px-10 pb-9 pt-10 xl:mx-12 xl:mb-12">
        {/* Notch cut into the top-right corner, filled with the panel colour. */}
        <span aria-hidden="true" className="absolute -right-px -top-px size-24 rounded-bl-[30px] bg-side" />
        <h3 className="max-w-[340px] text-[24px] font-semibold leading-tight tracking-[-0.015em]">Scan the tag, the visit starts itself</h3>
        <div className="mt-5 flex items-end justify-between gap-6">
          <p className="max-w-[320px] text-[15px] leading-relaxed text-side-muted">
            The RFID reader finds the pet and the scale sends the weight, so the front desk only confirms.
          </p>
          <div className="flex shrink-0 -space-x-3" aria-hidden="true">
            <SpeciesDot kind="cat" />
            <SpeciesDot kind="paw" />
            <SpeciesDot kind="cat" />
          </div>
        </div>
      </div>
    </aside>
  );
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { next } = await searchParams;
  const target = safeNext(next);
  const user = await userForSession(await readSessionToken((await cookies()).get(STAFF_COOKIE)?.value));
  if (user) redirect(target ?? homeFor(user.role));

  // One sample account per role, in assistant → vet → admin order.
  const order = { assistant: 0, vet: 1, admin: 2 } as const;
  const examples = [...DEFAULT_USERS].sort((a, b) => order[a.role] - order[b.role]).map(({ email, role }) => ({ email, role }));

  return (
    <main className="grid min-h-dvh bg-bg p-4 lg:h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-4 lg:p-6">
      <div className="flex flex-col px-2 py-8 sm:px-8 lg:overflow-y-auto lg:py-6">
        <div className="m-auto w-full max-w-[400px]">
          <div className="flex flex-col items-start">
            <BrandMark size={40} tone="brand" />
            <span className="mt-1.5 text-[20px] font-bold tracking-[-0.02em] text-ink">PetVerse</span>
          </div>
          <h1 className="mt-8 text-[34px] font-bold leading-none tracking-[-0.03em] text-ink">Sign in</h1>
          <p className="mt-2 text-[15px] text-muted">Veterinary Management System</p>

          <LoginForm next={target} examples={examples} quick={quickLoginEnabled()} />
        </div>
        <p className="mx-auto mt-8 w-full max-w-[400px] text-xs text-muted">
          &copy; {new Date().getFullYear()} PetVerse &middot; CvSU Imus
        </p>
      </div>

      <BrandPanel />
    </main>
  );
}
