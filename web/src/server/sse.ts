import { getInitialEvents, subscribe, type BusEvent } from "@/lib/bus";

export const PING_MS = 15_000;

/**
 * Server-Sent Events response fed by the bus. `project` maps each event to the payload to send
 * (or null to drop it). The bus subscription is removed when the client disconnects
 * (request.signal abort) or the stream is cancelled.
 */
export function sseResponse(req: Request, project: (e: BusEvent) => object | null): Response {
  const enc = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const send = (s: string) => {
        if (closed) return;
        try {
          controller.enqueue(enc.encode(s));
        } catch {
          cleanup();
        }
      };
      const off = subscribe((e) => {
        const out = project(e);
        if (out) send(`data: ${JSON.stringify(out)}\n\n`);
      });
      const ping = setInterval(() => send(": ping\n\n"), PING_MS);
      const onAbort = () => cleanup();
      cleanup = () => {
        if (closed) return;
        closed = true;
        off();
        clearInterval(ping);
        req.signal.removeEventListener("abort", onAbort);
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };
      send(": connected\n\n");
      for (const ev of getInitialEvents()) {
        const out = project(ev);
        if (out) send(`data: ${JSON.stringify(out)}\n\n`);
      }
      if (req.signal.aborted) cleanup();
      else req.signal.addEventListener("abort", onAbort, { once: true });
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}

/** Public projection: weights only, never pet, owner, tag or device data. */
export function publicProjection(e: BusEvent): object | null {
  if (e.type === "live") return { type: "live", weight_kg: e.weight_kg, stable: e.stable, stable_count: e.stable_count };
  if (e.type === "saved") return { type: "saved", weight_kg: e.weight_kg };
  return null;
}
