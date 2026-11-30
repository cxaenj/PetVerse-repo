import { Clock, Cpu, Monitor, Nfc, Scale, Wifi, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { listDevices } from "@/server/queries";
import { cn, EmptyState, PageHeader } from "@/components/app";

export const dynamic = "force-dynamic";

/** RSSI in dBm to 0–4 bars (−50 or better is full). */
function bars(rssi: number | null) {
  if (rssi === null) return 0;
  if (rssi >= -55) return 4;
  if (rssi >= -67) return 3;
  if (rssi >= -78) return 2;
  if (rssi >= -90) return 1;
  return 0;
}

function signalWord(n: number) {
  return ["No signal", "Weak", "Fair", "Good", "Strong"][n];
}

function ago(iso: string | null, now: number) {
  if (!iso) return "Never";
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86_400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86_400)} d ago`;
}

function Tile({ icon: Icon, label, value, sub, children }: { icon: LucideIcon; label: string; value: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex min-h-[190px] flex-col rounded-[26px] border border-line bg-panel p-5">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-full border border-line text-ink">
          <Icon aria-hidden="true" size={17} strokeWidth={1.5} />
        </span>
        <span className="text-[15px] font-medium text-ink">{label}</span>
      </div>
      <div className="mt-auto flex items-end justify-between gap-3 pt-5">
        <div className="min-w-0">
          <p data-num className="truncate text-[36px] font-light leading-none tracking-[-0.03em] text-ink">
            {value}
          </p>
          {sub ? <p className="mt-2 text-xs text-muted">{sub}</p> : null}
        </div>
        {children ? <div aria-hidden="true">{children}</div> : null}
      </div>
    </div>
  );
}

function PartTile({ icon: Icon, name, chip, role, ok, stale }: { icon: LucideIcon; name: string; chip: string; role: string; ok: boolean | undefined; stale: boolean }) {
  const word = ok === undefined ? "No report" : ok ? "Working" : "Fault";
  const title = stale ? "From the last heartbeat; the station is offline now" : undefined;
  return (
    <div className="flex min-h-[170px] flex-col rounded-[26px] border border-line bg-panel p-5">
      <div className="flex items-start justify-between gap-3">
        <span className="grid size-12 place-items-center rounded-full bg-ink text-bg">
          <Icon aria-hidden="true" size={20} strokeWidth={1.5} />
        </span>
        <span
          className={cn(
            "flex h-8 items-center gap-2 rounded-full border px-3 text-xs font-medium",
            ok === undefined || stale ? "border-line text-muted" : ok ? "border-ok/30 text-ok" : "border-bad/30 text-bad",
          )}
          title={title}
        >
          <span className={cn("size-1.5 rounded-full", ok === undefined ? "bg-muted" : ok ? "bg-ok" : "bg-bad")} />
          {stale && ok !== undefined ? `Last: ${word}` : word}
        </span>
      </div>
      <p className="mt-auto pt-5 text-[19px] font-medium tracking-[-0.01em] text-ink">{name}</p>
      <p className="text-xs text-muted">
        <span data-num className="font-mono">{chip}</span> · {role}
      </p>
    </div>
  );
}

export default function DevicePage() {
  const devices = listDevices();
  const now = Date.now();

  return (
    <div className="flex flex-col gap-5 lg:min-h-[calc(100dvh-148px)]">
      <PageHeader title="Device" description="ESP32 scale station: heartbeat, Wi-Fi signal and the three parts it reports on." />

      {devices.length === 0 ? (
        <div className="rounded-[26px] border border-line bg-panel p-8">
          <EmptyState icon={Cpu} title="No device heartbeat received yet." />
        </div>
      ) : (
        devices.map((d) => {
          const b = bars(d.rssi);
          return (
            <section key={d.id} aria-labelledby={`dev-${d.id}`} className="grid flex-1 gap-4 lg:grid-cols-[360px_minmax(0,1fr)] xl:grid-cols-[400px_minmax(0,1fr)]">
              <div className="flex min-h-[300px] flex-col rounded-[28px] bg-deep p-6 text-deep-ink">
                <div className="flex items-start justify-between gap-3">
                  <span className="grid size-12 place-items-center rounded-full border border-deep-ink/40">
                    <Cpu aria-hidden="true" size={20} strokeWidth={1.5} />
                  </span>
                  <span
                    className={cn(
                      "flex h-8 items-center gap-2 rounded-full px-3 text-xs font-medium",
                      d.online ? "bg-ok text-deep" : "bg-deep-raise text-deep-muted",
                    )}
                  >
                    <span className={cn("size-1.5 rounded-full", d.online ? "bg-deep" : "bg-bad")} />
                    {d.online ? "Online" : "Offline"}
                  </span>
                </div>
                <h2 id={`dev-${d.id}`} data-num className="mt-6 font-mono text-[30px] leading-tight tracking-[-0.02em]">
                  {d.id}
                </h2>
                <p className="text-sm text-deep-muted">{d.name || "Scale station"}</p>

                <p className="mt-auto pt-6 text-xs text-deep-muted">Current state</p>
                <p data-num className="font-mono text-[34px] leading-tight tracking-[-0.02em]">
                  {d.state || "--"}
                </p>
                <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
                  <div className="rounded-full border border-deep-line bg-deep-raise px-4 py-2.5">
                    <dt className="text-[11px] text-deep-muted">Firmware</dt>
                    <dd data-num className="truncate font-mono text-[13px]">{d.fw_version || "--"}</dd>
                  </div>
                  <div className="rounded-full border border-deep-line bg-deep-raise px-4 py-2.5">
                    <dt className="text-[11px] text-deep-muted">IP address</dt>
                    <dd data-num className="truncate font-mono text-[13px]">{d.ip || "--"}</dd>
                  </div>
                </dl>
              </div>

              <div className="flex flex-col gap-4">
                <div className="grid flex-1 gap-4 sm:grid-cols-2">
                  <Tile icon={Wifi} label="Wi-Fi signal" value={d.rssi === null ? "--" : <>{d.rssi}<span className="ml-1 text-sm text-muted">dBm</span></>} sub={signalWord(b)}>
                    <div className="flex h-10 items-end gap-1.5">
                      {[1, 2, 3, 4].map((i) => (
                        <span key={i} className={cn("w-2 rounded-full", i <= b ? "bg-ink" : "bg-ink/15")} style={{ height: `${20 + i * 20}%` }} />
                      ))}
                    </div>
                  </Tile>
                  <Tile
                    icon={Clock}
                    label="Last heartbeat"
                    value={ago(d.last_seen, now)}
                    sub={d.last_seen ? d.last_seen.slice(0, 19).replace("T", " ") : "No heartbeat yet"}
                  />
                </div>
                <div className="grid flex-1 gap-4 sm:grid-cols-3">
                  <PartTile icon={Nfc} name="Tag reader" chip="RC522" role="reads the pet's RFID tag" ok={d.parts?.rfid} stale={!d.online} />
                  <PartTile icon={Scale} name="Load cell" chip="HX711" role="weighs the pet" ok={d.parts?.hx711} stale={!d.online} />
                  <PartTile icon={Monitor} name="Display" chip="ILI9488" role="shows name and weight" ok={d.parts?.tft} stale={!d.online} />
                </div>
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}
