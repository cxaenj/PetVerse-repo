"use client";

import { useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { buttonClass } from "@/components/app/Button";

export default function LoginForm({ next }: { next: string }) {
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPass, setShowPass] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ passcode }),
      });
      if (res.ok) {
        window.location.assign(next);
        return;
      }
      setError(res.status === 401 ? "That passcode is not right. Try again." : "Could not sign in. Try again.");
    } catch {
      setError("Could not reach the server. Check the connection and try again.");
    }
    setBusy(false);
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {error && (
        <div role="alert" className="rounded-sm border border-bad/30 bg-bad/8 px-3.5 py-2.5 text-sm text-bad">
          {error}
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="passcode" className="text-[13px] font-medium text-ink">
          Passcode
        </label>
        <div className="relative">
          <input
            id="passcode"
            name="passcode"
            type={showPass ? "text" : "password"}
            autoComplete="current-password"
            autoFocus
            required
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "passcode-error" : undefined}
            className="h-9 w-full rounded-sm border border-line bg-panel px-3 pr-10 text-sm text-ink transition-colors duration-150 placeholder:text-muted/70 hover:border-muted/40 focus-visible:border-accent"
            placeholder="Enter clinic passcode"
          />
          <button
            type="button"
            onClick={() => setShowPass((v) => !v)}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-ink"
            aria-label={showPass ? "Hide passcode" : "Show passcode"}
            tabIndex={-1}
          >
            {showPass ? <EyeOff size={16} strokeWidth={1.5} /> : <Eye size={16} strokeWidth={1.5} />}
          </button>
        </div>
      </div>

      <button
        type="submit"
        disabled={busy || passcode.length === 0}
        className={buttonClass({ variant: "primary", size: "md", className: "h-10 w-full" })}
      >
        {busy ? "Signing in\u2026" : "Sign in"}
      </button>
    </form>
  );
}
