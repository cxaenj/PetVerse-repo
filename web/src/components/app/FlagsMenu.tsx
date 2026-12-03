"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ArrowRight, Bell, Nfc, Scale } from "lucide-react";
import type { FlagPreview } from "@/app/api/flags/route";
import { kg, pctText, timeAgo } from "./Clinic";
import { PetAvatar } from "./PetAvatar";
import { cn } from "./cn";

type State = { status: "idle" | "loading" | "error" } | { status: "ready"; flags: FlagPreview[]; total: number };

function FlagItem({ f }: { f: FlagPreview }) {
  const weight = f.kind === "weight";
  return (
    <Link
      href="/app/flags"
      role="menuitem"
      className="flex items-center gap-3 rounded-[14px] px-3 py-2.5 hover:bg-surface focus-visible:bg-surface"
    >
      {f.pet_id ? (
        <PetAvatar petId={f.pet_id} name={f.pet_name ?? "Pet"} species={f.species ?? "cat"} photoUpdatedAt={f.photo_updated_at} className="size-10 rounded-[10px]" />
      ) : (
        <span className="grid size-10 shrink-0 place-items-center rounded-[10px] border border-dashed border-line text-muted">
          <Nfc aria-hidden="true" size={17} strokeWidth={1.6} />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate text-[14.5px] font-semibold text-ink">
            {weight ? f.pet_name ?? "Unknown pet" : "Unknown tag"}
          </span>
          <span className="shrink-0 text-xs text-muted">{timeAgo(f.created_at)}</span>
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted">
          {weight ? (
            <>
              <Scale aria-hidden="true" size={13} strokeWidth={1.8} className="shrink-0 text-bad" />
              <span data-num className="truncate">
                {kg(f.reading_kg)}, expected {kg(f.expected_kg)}
                {f.pct !== null ? <span className="font-semibold text-bad"> {pctText(f.pct)}</span> : null}
              </span>
            </>
          ) : (
            <span data-num className="truncate font-mono text-xs">{f.tag_uid}</span>
          )}
        </span>
      </span>
    </Link>
  );
}

/** Desktop bell: opens a dropdown with the newest open flags, loaded when it opens. */
export function FlagsMenu({ openFlags }: { openFlags: number }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<State>({ status: "idle" });
  const ref = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const pathname = usePathname();

  const load = useCallback(async () => {
    setState((s) => (s.status === "ready" ? s : { status: "loading" }));
    try {
      const res = await fetch("/api/flags?limit=6", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as { flags: FlagPreview[]; total: number };
      setState({ status: "ready", ...body });
    } catch {
      setState({ status: "error" });
    }
  }, []);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    void load();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open, load]);

  const total = state.status === "ready" ? state.total : openFlags;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={total > 0 ? `Flags, ${total} open` : "Flags"}
        onClick={() => setOpen((v) => !v)}
        className={cn("glass-press relative grid size-11 place-items-center rounded-full text-ink hover:bg-ink/6", open && "bg-ink/6")}
      >
        <Bell aria-hidden="true" size={26} strokeWidth={1.7} />
        {total > 0 ? <span aria-hidden="true" className="absolute right-2 top-1.5 size-2.5 rounded-full bg-bad ring-2 ring-bg" /> : null}
      </button>

      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label="Open flags"
          className="absolute right-0 top-full z-40 mt-2 w-[380px] rounded-[22px] border border-line bg-panel p-2 shadow-[var(--card-shadow)]"
        >
          <div className="flex items-center justify-between px-3 pb-2 pt-2">
            <p className="text-[16px] font-bold text-ink">Flags</p>
            {total > 0 ? (
              <span className="rounded-full bg-bad/10 px-2.5 py-0.5 text-xs font-semibold text-bad" data-num>
                {total} open
              </span>
            ) : null}
          </div>

          <div className="max-h-[360px] overflow-y-auto">
            {state.status === "ready" ? (
              state.flags.length === 0 ? (
                <p className="px-3 py-8 text-center text-sm text-muted">Nothing to check. Every reading is in order.</p>
              ) : (
                <ul className="space-y-0.5">
                  {state.flags.map((f) => (
                    <li key={f.id}>
                      <FlagItem f={f} />
                    </li>
                  ))}
                </ul>
              )
            ) : state.status === "error" ? (
              <p className="px-3 py-6 text-center text-sm text-muted">
                Could not load flags.{" "}
                <button type="button" onClick={() => void load()} className="font-medium text-accent hover:underline">
                  Try again
                </button>
              </p>
            ) : (
              <ul aria-hidden="true" className="space-y-1 px-1 py-1">
                {[0, 1, 2].map((i) => (
                  <li key={i} className="flex items-center gap-3 px-2 py-2">
                    <span className="size-10 animate-pulse rounded-[10px] bg-surface" />
                    <span className="flex-1 space-y-2">
                      <span className="block h-3 w-1/2 animate-pulse rounded bg-surface" />
                      <span className="block h-3 w-3/4 animate-pulse rounded bg-surface" />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <Link
            href="/app/flags"
            role="menuitem"
            className="mt-1 flex h-11 items-center justify-center gap-2 rounded-[14px] border-t border-line text-[14px] font-semibold text-accent hover:bg-surface"
          >
            {state.status === "ready" && state.total > state.flags.length ? `See all ${state.total} flags` : "Go to Flags"}
            <ArrowRight aria-hidden="true" size={16} strokeWidth={2} />
          </Link>
        </div>
      ) : null}
    </div>
  );
}
