"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Clock, Cpu, Gauge, Monitor, Nfc, Scale, Wifi, type LucideIcon } from "lucide-react";
import { Button, cn, EmptyState, fmtDateTime, StatusBadge, timeAgo, useLiveRefresh, sendJson } from "@/components/app";
import { ErrorNote, SectionHeader } from "../_ui/shared";

type Parts = { rfid: boolean; hx711: boolean; tft: boolean };

export type AdminDevice = {
  id: string;
  name: string | null;
  last_seen: string | null;
  ip: string | null;
  rssi: number | null;
  fw_version: string | null;
  state: string | null;
  calibrated_at: string | null;
  parts: Parts | null;
};

const ONLINE_WINDOW_MS = 30_000;

/** RSSI in dBm to 0-4 bars. */
function bars(rssi: number | null) {
  if (rssi === null) return 0;
  if (rssi >= -55) return 4;
  if (rssi >= -67) return 3;
  if (rssi >= -78) return 2;
  if (rssi >= -90) return 1;
  return 0;
}
const SIGNAL_WORD = ["No signal", "Weak", "Fair", "Good", "Strong"];

function SignalBars({ n }: { n: number }) {
  return (
    <span aria-hidden="true" className="flex h-7 items-end gap-1">
      {[1, 2, 3, 4].map((i) => (
        <span key={i} className={cn("w-1.5 rounded-full", i <= n ? "bg-ink" : "bg-ink/15")} style={{ height: `${25 * i}%` }} />
      ))}
    </span>
  );
}

function Stat({ icon: Icon, label, children, sub, aside }: { icon: LucideIcon; label: string; children: ReactNode; sub?: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex min-h-[150px] flex-col rounded-[24px] border border-line bg-panel shadow-[var(--card-shadow)] p-5">
      <div className="flex items-center gap-2.5 text-sm font-medium text-ink">
        <span className="grid size-9 place-items-center rounded-full border border-line">
          <Icon aria-hidden="true" size={16} strokeWidth={1.5} />
        </span>
        {label}
      </div>
      <div className="mt-auto flex items-end justify-between gap-3 pt-4">
        <div className="min-w-0">
          <div className="truncate text-[28px] font-light leading-none tracking-[-0.03em] text-ink">{children}</div>
          {sub ? <div className="mt-2 text-xs text-muted">{sub}</div> : null}
        </div>
        {aside}
      </div>
    </div>
  );
}

function Part({ icon: Icon, name, chip, ok, stale }: { icon: LucideIcon; name: string; chip: string; ok: boolean | undefined; stale: boolean }) {
  const word = ok === undefined ? "No report" : ok ? "OK" : "Fault";
  return (
    <li className="flex items-center gap-3 rounded-full border border-line bg-panel py-2 pl-2 pr-4">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface text-ink">
        <Icon aria-hidden="true" size={16} strokeWidth={1.5} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-ink">{name}</span>
        <span data-num className="block font-mono text-[11px] text-muted">
          {chip}
        </span>
      </span>
      <StatusBadge tone={ok === undefined || stale ? "idle" : ok ? "ok" : "bad"}>{stale && ok !== undefined ? `Last: ${word}` : word}</StatusBadge>
    </li>
  );
}

function DeviceCard({ d, now }: { d: AdminDevice; now: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const seen = d.last_seen ? Date.parse(d.last_seen) : NaN;
  const online = Number.isFinite(seen) && now - seen <= ONLINE_WINDOW_MS;
  const b = bars(d.rssi);

  async function calibrate() {
    setBusy(true);
    setErr(null);
    try {
      await sendJson(`/api/admin/devices/${encodeURIComponent(d.id)}`, {});
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not record the calibration.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby={`dev-${d.id}`} className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
      <div className="flex flex-col rounded-[28px] bg-deep p-6 text-deep-ink">
        <div className="flex items-start justify-between gap-3">
          <span className="grid size-11 place-items-center rounded-full border border-deep-ink/40">
            <Cpu aria-hidden="true" size={19} strokeWidth={1.5} />
          </span>
          <span
            className={cn(
              "flex h-8 items-center gap-2 rounded-full px-3 text-xs font-medium",
              online ? "bg-info text-deep" : "bg-deep-raise text-deep-muted",
            )}
          >
            <span aria-hidden="true" className={cn("size-1.5 rounded-full", online ? "bg-deep" : "bg-bad")} />
            {online ? "Online" : "Offline"}
          </span>
        </div>
        <h3 id={`dev-${d.id}`} className="mt-6 text-[26px] leading-tight tracking-[-0.02em]">
          {d.name || "Scale station"}
        </h3>
        <p data-num className="font-mono text-sm text-deep-muted">
          {d.id}
        </p>
        <p className="mt-auto pt-6 text-xs text-deep-muted">State</p>
        <p data-num className="font-mono text-[26px] leading-tight">
          {d.state || "–"}
        </p>
        <dl className="mt-4 grid grid-cols-2 gap-2">
          <div className="rounded-full border border-deep-line bg-deep-raise px-4 py-2">
            <dt className="text-[11px] text-deep-muted">Firmware</dt>
            <dd data-num className="truncate font-mono text-[13px]">{d.fw_version || "–"}</dd>
          </div>
          <div className="rounded-full border border-deep-line bg-deep-raise px-4 py-2">
            <dt className="text-[11px] text-deep-muted">IP address</dt>
            <dd data-num className="truncate font-mono text-[13px]">{d.ip || "–"}</dd>
          </div>
        </dl>
      </div>

      <div className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <Stat icon={Clock} label="Last seen" sub={d.last_seen ? <span data-num>{fmtDateTime(d.last_seen)}</span> : "No heartbeat yet"}>
            <span data-num>{d.last_seen ? timeAgo(d.last_seen, now) : "Never"}</span>
          </Stat>
          <Stat
            icon={Wifi}
            label="Wi-Fi signal"
            sub={<>{SIGNAL_WORD[b]}{!online && d.rssi !== null ? " at last heartbeat" : ""}</>}
            aside={<SignalBars n={b} />}
          >
            {d.rssi === null ? (
              "–"
            ) : (
              <span data-num>
                {d.rssi}
                <span className="ml-1 text-sm text-muted">dBm</span>
              </span>
            )}
          </Stat>
          <Stat
            icon={Gauge}
            label="Last calibration"
            sub={d.calibrated_at ? <span data-num>{fmtDateTime(d.calibrated_at)}</span> : "Not recorded"}
          >
            <span data-num>{d.calibrated_at ? timeAgo(d.calibrated_at, now) : "Never"}</span>
          </Stat>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-line bg-panel shadow-[var(--card-shadow)] px-5 py-3">
          <p className="text-sm text-muted">Calibrated the scale with a reference weight? Record it here.</p>
          <Button variant="secondary" onClick={calibrate} disabled={busy}>
            <Gauge aria-hidden="true" strokeWidth={1.6} />
            {busy ? "Saving..." : "Mark calibrated now"}
          </Button>
        </div>
        <ErrorNote>{err}</ErrorNote>
        <div>
          <h4 className="mb-2 text-[13px] font-medium text-muted">Parts {online ? "" : "(from the last heartbeat)"}</h4>
          <ul className="grid gap-2 sm:grid-cols-3">
            <Part icon={Nfc} name="Tag reader" chip="RFID · RC522" ok={d.parts?.rfid} stale={!online} />
            <Part icon={Scale} name="Load cell" chip="HX711" ok={d.parts?.hx711} stale={!online} />
            <Part icon={Monitor} name="Display" chip="TFT · ILI9488" ok={d.parts?.tft} stale={!online} />
          </ul>
        </div>
      </div>
    </section>
  );
}

export function DevicesClient({ devices: initial }: { devices: AdminDevice[] }) {
  const [devices, setDevices] = useState(initial);
  useEffect(() => setDevices(initial), [initial]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(t);
  }, []);

  const router = useRouter();
  const idsRef = useRef<string[]>([]);
  idsRef.current = devices.map((d) => d.id);
  useLiveRefresh(["admin"], (e) => {
    if (e.type !== "heartbeat") return;
    const known = idsRef.current.includes(e.device_id);
    setDevices((list) =>
      list.map((d) =>
        d.id === e.device_id
          ? { ...d, rssi: e.rssi ?? d.rssi, parts: (e.parts as Parts | undefined) ?? d.parts, state: e.state ?? d.state, last_seen: e.at }
          : d,
      ),
    );
    setNow(Date.now());
    if (!known) router.refresh();
  });

  return (
    <div className="flex flex-col gap-6">
      <SectionHeader title="Devices" description="The scale station: whether it is online, Wi-Fi signal, calibration, and the parts it reports on." />
      {devices.length === 0 ? (
        <div className="rounded-[24px] border border-line bg-panel shadow-[var(--card-shadow)]">
          <EmptyState icon={Cpu} title="No scale has checked in yet.">
            The scale appears here after its first heartbeat. Make sure it is powered on and on the clinic Wi-Fi.
          </EmptyState>
        </div>
      ) : (
        devices.map((d) => <DeviceCard key={d.id} d={d} now={now} />)
      )}
    </div>
  );
}
