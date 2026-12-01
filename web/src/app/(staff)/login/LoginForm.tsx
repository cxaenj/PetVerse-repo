"use client";

import { useRef, useState, type FormEvent } from "react";
import { Eye, EyeOff, LoaderCircle, Lock, Mail, Settings, Stethoscope, UserRound, type LucideIcon } from "lucide-react";
import type { Role } from "@/server/auth";
import { cn } from "@/components/app/cn";

const ROLE_LABEL: Record<Role, string> = { assistant: "Assistant", vet: "Vet", admin: "Admin" };
const ROLE_ICON: Record<Role, LucideIcon> = { assistant: UserRound, vet: Stethoscope, admin: Settings };

const field =
  "h-12 w-full rounded-[14px] border border-line bg-panel pl-11 pr-4 text-[15px] text-ink transition-colors duration-150 placeholder:text-muted hover:border-muted/50 focus-visible:border-accent";

export default function LoginForm({
  next,
  examples,
  quick,
}: {
  next: string | null;
  examples: { email: string; role: Role }[];
  /** Dev only: tapping a sample account signs straight in instead of filling the email. */
  quick: boolean;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [quickBusy, setQuickBusy] = useState<string | null>(null);
  const passRef = useRef<HTMLInputElement>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (res.ok) {
        // The role comes from the account: assistants land on Live intake, vets on the queue, admins on Admin.
        const body = (await res.json()) as { home: string };
        window.location.assign(next ?? body.home);
        return;
      }
      setError(res.status === 401 ? "That email and password do not match. Try again." : "Could not sign in. Try again.");
    } catch {
      setError("Could not reach the server. Check the connection and try again.");
    }
    setBusy(false);
  }

  async function quickSignIn(target: string) {
    setQuickBusy(target);
    setError(null);
    try {
      const res = await fetch("/api/login/quick", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: target }),
      });
      if (res.ok) {
        const body = (await res.json()) as { home: string };
        window.location.assign(next ?? body.home);
        return;
      }
      setError("Could not sign in with that sample account. Use the email and password instead.");
    } catch {
      setError("Could not reach the server. Check the connection and try again.");
    }
    setQuickBusy(null);
  }

  return (
    <form onSubmit={onSubmit} noValidate className="mt-8">
      {error ? (
        <div role="alert" className="mb-5 rounded-[12px] bg-bad/10 px-4 py-2.5 text-sm text-bad">
          {error}
        </div>
      ) : null}

      <label htmlFor="email" className="block text-[14px] font-semibold text-ink">
        Email address
      </label>
      <div className="relative mt-2">
        <Mail aria-hidden="true" size={18} strokeWidth={1.7} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
        <input
          id="email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus
          required
          placeholder="assistant@petverse.local"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={error ? true : undefined}
          className={field}
        />
      </div>

      <label htmlFor="password" className="mt-5 block text-[14px] font-semibold text-ink">
        Password
      </label>
      <div className="relative mt-2">
        <Lock aria-hidden="true" size={18} strokeWidth={1.7} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
        <input
          ref={passRef}
          id="password"
          name="password"
          type={showPass ? "text" : "password"}
          autoComplete="current-password"
          required
          placeholder="Your password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-invalid={error ? true : undefined}
          className={cn(field, "pr-12")}
        />
        <button
          type="button"
          onClick={() => setShowPass((v) => !v)}
          className="absolute right-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-muted hover:text-ink"
          aria-label={showPass ? "Hide password" : "Show password"}
        >
          {showPass ? <EyeOff size={18} strokeWidth={1.6} /> : <Eye size={18} strokeWidth={1.6} />}
        </button>
      </div>

      <button
        type="submit"
        disabled={busy || email.trim().length === 0 || password.length === 0}
        className="mt-7 h-12 w-full rounded-[14px] bg-accent text-[16px] font-semibold text-accent-ink transition-colors duration-150 hover:bg-accent/90 disabled:opacity-60"
      >
        {busy ? "Signing in…" : "Sign in"}
      </button>

      <p className="mt-4 text-[14px] leading-relaxed text-muted">
        No account or forgot your password? <span className="text-ink">Ask the clinic admin.</span>
      </p>

      {examples.length > 0 ? (
        <section aria-labelledby="examples-title" className="mt-8">
          <h2 id="examples-title" className="text-[13px] font-medium text-muted">
            {quick ? "Sample accounts, tap one to sign in" : "Sample accounts, tap one to fill in its email"}
          </h2>
          <ul className="mt-3 flex flex-wrap gap-2.5">
            {examples.map((x) => {
              const on = quick ? quickBusy === x.email : email === x.email;
              const signingIn = quick && on;
              // Busy shows as a spinner in the icon circle; the label stays put so the chip keeps its width.
              const Icon = signingIn ? LoaderCircle : ROLE_ICON[x.role];
              return (
                <li key={x.email}>
                  <button
                    type="button"
                    disabled={busy || quickBusy !== null}
                    onClick={() => {
                      if (quick) return void quickSignIn(x.email);
                      setEmail(x.email);
                      passRef.current?.focus();
                    }}
                    aria-pressed={quick ? undefined : on}
                    aria-busy={quick && on ? true : undefined}
                    aria-label={signingIn ? `Signing in as ${ROLE_LABEL[x.role]}` : undefined}
                    title={x.email}
                    className={cn(
                      "flex h-12 items-center gap-2.5 rounded-full border bg-panel pl-1.5 pr-5 text-[15px] font-medium text-ink shadow-[var(--card-shadow)] transition-colors duration-150 disabled:cursor-default disabled:opacity-60",
                      on ? "border-accent" : "border-line hover:border-accent/50",
                    )}
                  >
                    <span className="grid size-9 place-items-center rounded-full bg-mint text-mint-ink">
                      <Icon aria-hidden="true" size={18} strokeWidth={1.8} className={signingIn ? "motion-safe:animate-spin" : undefined} />
                    </span>
                    {ROLE_LABEL[x.role]}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </form>
  );
}
