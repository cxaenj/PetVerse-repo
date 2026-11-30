"use client";

import { useState, type FormEvent } from "react";

export default function LoginForm({ next }: { next: string }) {
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <div>
        <label htmlFor="passcode" className="mb-1.5 block text-sm font-medium">
          Passcode
        </label>
        <input
          id="passcode"
          name="passcode"
          type="password"
          autoComplete="current-password"
          autoFocus
          required
          value={passcode}
          onChange={(e) => setPasscode(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "passcode-error" : undefined}
          className="block h-11 w-full rounded-md border border-line bg-panel px-3 text-ink outline-none focus:border-accent"
        />
        {error && (
          <p id="passcode-error" role="alert" className="mt-1.5 text-sm text-bad">
            {error}
          </p>
        )}
      </div>
      <button
        type="submit"
        disabled={busy || passcode.length === 0}
        className="h-11 w-full rounded-md bg-accent px-4 font-medium text-accent-ink disabled:opacity-60"
      >
        {busy ? "Signing in" : "Sign in"}
      </button>
    </form>
  );
}
