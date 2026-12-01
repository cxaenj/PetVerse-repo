"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import type { BusEvent } from "@/lib/bus";

/* ---------- live refresh ---------- */

type Scope = Extract<BusEvent, { type: "changed" }>["scope"];

/**
 * Re-render the current server page when the clinic data in `scopes` changes anywhere
 * (scale, another staff member, another tab). `onEvent` also receives every raw bus event.
 */
export function useLiveRefresh(scopes: Scope[], onEvent?: (e: BusEvent) => void) {
  const router = useRouter();
  const key = scopes.join(",");
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;
  useEffect(() => {
    const wanted = new Set(key.split(","));
    let timer: ReturnType<typeof setTimeout> | null = null;
    const es = new EventSource("/api/stream");
    es.onmessage = (msg) => {
      let ev: BusEvent;
      try { ev = JSON.parse(msg.data) as BusEvent; } catch { return; }
      onEventRef.current?.(ev);
      if (ev.type === "changed" && wanted.has(ev.scope)) {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => router.refresh(), 150);
      }
    };
    return () => {
      if (timer) clearTimeout(timer);
      es.close();
    };
  }, [key, router]);
}

/** POST/PATCH JSON to a staff API; throws Error(message) on a non-2xx reply. */
export async function sendJson<T = unknown>(url: string, body: unknown, method: "POST" | "PATCH" = "POST"): Promise<T> {
  const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data as T;
}
