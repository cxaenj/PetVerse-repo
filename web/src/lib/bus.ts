import type { Live, ScanFound, Heartbeat, TareMode } from "@/contracts/device";

export type BusEvent =
  | ({ type: "live" } & Live)
  | { type: "scan"; device_id: string; uid: string; pet: ScanFound | null; at: string }
  | { type: "saved"; measurement_id: string; pet_id: number; weight_kg: number; tare_mode: TareMode; at: string }
  | { type: "heartbeat"; device_id: string; online: true; rssi: number; parts: Heartbeat["parts"]; state: Heartbeat["state"]; at: string };

type Listener = (e: BusEvent) => void;
const g = globalThis as unknown as { __pvBus?: Set<Listener> };
const listeners = (g.__pvBus ??= new Set<Listener>());

export function publish(e: BusEvent): void {
  for (const fn of listeners) {
    try { fn(e); } catch { /* a broken subscriber must not stop others */ }
  }
}

export function subscribe(fn: Listener): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export const listenerCount = () => listeners.size;
