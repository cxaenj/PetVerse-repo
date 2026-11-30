import type { Metadata } from "next";
import LoginForm from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };

/** Only same-site relative paths are allowed as a post-login target. */
function safeNext(raw: string | string[] | undefined): string {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return v && v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") ? v : "/app/live";
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { next } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/mark.svg" alt="" width={32} height={32} />
          <span className="text-lg font-semibold tracking-tight">PetVerse</span>
        </div>
        <h1 className="mb-1 text-2xl font-semibold">Staff sign in</h1>
        <p className="mb-6 text-sm text-muted">Enter the clinic passcode to open the intake app.</p>
        <LoginForm next={safeNext(next)} />
      </div>
    </main>
  );
}
