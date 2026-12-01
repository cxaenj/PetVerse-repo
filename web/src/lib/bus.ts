import type { Live, ScanFound, Heartbeat, TareMode } from "@/contracts/device";

export type BusEvent =
  | ({ type: "live" } & Live)
  | { type: "scan"; device_id: string; uid: string; pet: ScanFound | null; at: string }
  | { type: "saved"; measurement_id: string; pet_id: number; visit_id: number; weight_kg: number; tare_mode: TareMode; held: boolean; at: string }
  /** Something staff pages show was written; pages in this scope should refresh. */
  | { type: "changed"; scope: "queue" | "flags" | "care" | "pets" | "admin"; at: string }
  | { type: "photo"; pet_id: number; photo_updated_at: string | null; at: string }
  | { type: "heartbeat"; device_id: string; online: true; rssi: number; parts: Heartbeat["parts"]; state: Heartbeat["state"]; at: string };

type Listener = (e: BusEvent) => void;
type GlobalBusState = {
  __pvBus?: Set<Listener>;
  __pvLatestLive?: ({ type: "live" } & Live) | null;
  __pvLatestScan?: { type: "scan"; device_id: string; uid: string; pet: ScanFound | null; at: string } | null;
  __pvLatestAt?: number;
};
const g = globalThis as unknown as GlobalBusState;
const listeners = (g.__pvBus ??= new Set<Listener>());

export function publish(e: BusEvent): void {
  g.__pvLatestAt = Date.now();
  if (e.type === "live") g.__pvLatestLive = e;
  else if (e.type === "scan") g.__pvLatestScan = e;
  else if (e.type === "saved") {
    g.__pvLatestLive = null;
    g.__pvLatestScan = null;
  }
  for (const fn of listeners) {
    try { fn(e); } catch { /* a broken subscriber must not stop others */ }
  }
}

export function getInitialEvents(): BusEvent[] {
  const evts: BusEvent[] = [];
  if (g.__pvLatestAt && Date.now() - g.__pvLatestAt < 60_000) {
    if (g.__pvLatestScan) evts.push(g.__pvLatestScan);
    if (g.__pvLatestLive) evts.push(g.__pvLatestLive);
  }
  return evts;
}

export function subscribe(fn: Listener): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export const listenerCount = () => listeners.size;
