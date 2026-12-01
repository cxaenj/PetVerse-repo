"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Nfc,
  OctagonAlert,
  RotateCcw,
  Scale,
  TriangleAlert,
  User,
  Wifi,
  WifiOff,
} from "lucide-react";
import type { IntakeState } from "@/contracts/device";
import type { BusEvent } from "@/lib/bus";
import {
  announcePetPhoto,
  Button,
  buttonClass,
  Card,
  Chip,
  cn,
  DueBadge,
  DueSummaryBadge,
  EmptyState,
  fmtTime,
  kg,
  PageHeader,
  PawGlyph,
  pctText,
  PetAvatar,
  Select,
  SpeciesIcon,
  StageBadge,
  timeAgo,
  useLiveRefresh,
  sendJson,
  WeightBadge,
  type WeightStatus,
} from "@/components/app";
import type { LiveDueItem, LiveQueueRow } from "./data";

export type LivePet = {
  id: number;
  name: string;
  species: "cat" | "dog";
  breed: string | null;
  owner_name: string;
  photo_updated_at: string | null;
  tag_uids: string[];
};

export type LiveDevice = { id: string; name: string | null; last_seen: string | null; rssi: number | null };

/** Same thresholds as the server (FLAG_PCT 20, WATCH_PCT 10); used only until the page refreshes. */
const FLAG_PCT = 20;
const WATCH_PCT = 10;
const ONLINE_MS = 30_000;

/** The pet the card is about: from a tag scan, a saved reading, or today's latest reading on load. */
type Focus = { pet_id: number; visit_id: number | null; uid: string | null; at: string; expected_kg: number | null };
type Reading = { measurement_id: string; pet_id: number; visit_id: number; weight_kg: number; held: boolean; at: string };
type LiveWeight = { weight_kg: number; stable: boolean; stable_count: number; state: IntakeState };
type Msg = { tone: "ok" | "bad"; text: string };

function localPct(weight: number, expected: number | null): number | null {
  if (expected === null || expected <= 0) return null;
  return Math.round(((weight - expected) / expected) * 1000) / 10;
}
function localStatus(pct: number | null): WeightStatus {
  if (pct === null) return "first";
  const a = Math.abs(pct);
  return a > FLAG_PCT ? "flag" : a >= WATCH_PCT ? "watch" : "normal";
}
function wifiLabel(rssi: number | null) {
  if (rssi === null) return null;
  return rssi >= -60 ? "Strong" : rssi >= -70 ? "Good" : rssi >= -80 ? "Fair" : "Weak";
}

export function LiveIntakeClient({
  pets,
  queue,
  devices,
  due,
  canLinkTags,
}: {
  pets: LivePet[];
  queue: LiveQueueRow[];
  devices: LiveDevice[];
  due: Record<number, LiveDueItem[]>;
  canLinkTags: boolean;
}) {
  const router = useRouter();

  /* ---------- scale status ---------- */
  const [now, setNow] = useState<number | null>(null);
  const [deviceId, setDeviceId] = useState<string | null>(devices[0]?.id ?? null);
  const [seen, setSeen] = useState<Record<string, number>>(() =>
    Object.fromEntries(devices.filter((d) => d.last_seen).map((d) => [d.id, Date.parse(d.last_seen as string)])),
  );
  const [rssi, setRssi] = useState<Record<string, number | null>>(() => Object.fromEntries(devices.map((d) => [d.id, d.rssi])));

  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  /* ---------- current card ---------- */
  // Only the first render's data seeds the card; later refreshes update the rows, not the focus.
  const [latest] = useState(
    () =>
      [...queue]
        .filter((r) => r.measurement_id && r.captured_at && r.weight_kg !== null)
        .sort((a, b) => (b.captured_at ?? "").localeCompare(a.captured_at ?? ""))[0] ?? null,
  );
  const [focus, setFocus] = useState<Focus | null>(() =>
    latest ? { pet_id: latest.pet_id, visit_id: latest.visit_id, uid: null, at: latest.captured_at as string, expected_kg: latest.expected_kg } : null,
  );
  const [reading, setReading] = useState<Reading | null>(() =>
    latest
      ? {
          measurement_id: latest.measurement_id as string,
          pet_id: latest.pet_id,
          visit_id: latest.visit_id,
          weight_kg: latest.weight_kg as number,
          held: latest.held,
          at: latest.captured_at as string,
        }
      : null,
  );
  const [unknown, setUnknown] = useState<{ uid: string; at: string } | null>(null);
  const [live, setLive] = useState<LiveWeight | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [confirmed, setConfirmed] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg | null>(null);
  const [busy, setBusy] = useState(false);
  const [reassignOpen, setReassignOpen] = useState(false);
  const [reassignTo, setReassignTo] = useState("");
  const [linkTo, setLinkTo] = useState("");

  const resetActions = () => {
    setMsg(null);
    setReassignOpen(false);
    setReassignTo("");
    setConfirmed(null);
  };

  useLiveRefresh(["queue", "flags", "care"], (ev: BusEvent) => {
    if ("device_id" in ev) {
      setDeviceId(ev.device_id);
      setSeen((s) => ({ ...s, [ev.device_id]: Date.now() }));
    }
    if (ev.type === "heartbeat") {
      setRssi((r) => ({ ...r, [ev.device_id]: ev.rssi }));
    } else if (ev.type === "scan") {
      resetActions();
      setLive(null);
      setReading(null);
      setWaiting(false);
      if (ev.pet) {
        setUnknown(null);
        setFocus({ pet_id: ev.pet.pet_id, visit_id: ev.pet.visit_id, uid: ev.uid, at: ev.at, expected_kg: ev.pet.last_weight_kg });
      } else {
        setFocus(null);
        setLinkTo("");
        setUnknown({ uid: ev.uid, at: ev.at });
      }
    } else if (ev.type === "live") {
      if (ev.state === "READY" || ev.state === "BOOT_CHECK") {
        setLive(null);
        return;
      }
      if (ev.state === "SAVING" || ev.state === "SAVED") return;
      if (ev.pet_id !== null) {
        const pid = ev.pet_id;
        setFocus((f) => (f && f.pet_id === pid ? f : { pet_id: pid, visit_id: null, uid: null, at: new Date().toISOString(), expected_kg: null }));
        setReading((r) => (r && r.pet_id !== pid ? null : r));
        setUnknown(null);
      }
      setLive({ weight_kg: ev.weight_kg, stable: ev.stable, stable_count: ev.stable_count, state: ev.state });
    } else if (ev.type === "saved") {
      resetActions();
      setLive(null);
      setWaiting(false);
      setUnknown(null);
      setReading({ measurement_id: ev.measurement_id, pet_id: ev.pet_id, visit_id: ev.visit_id, weight_kg: ev.weight_kg, held: ev.held, at: ev.at });
      setFocus((f) =>
        f && f.pet_id === ev.pet_id
          ? { ...f, visit_id: ev.visit_id }
          : { pet_id: ev.pet_id, visit_id: ev.visit_id, uid: null, at: ev.at, expected_kg: null },
      );
    } else if (ev.type === "photo") {
      announcePetPhoto(ev.pet_id, ev.photo_updated_at);
    }
  });

  /* ---------- derived ---------- */
  const pet = focus ? pets.find((p) => p.id === focus.pet_id) ?? null : null;
  const row = reading ? queue.find((r) => r.measurement_id === reading.measurement_id) ?? null : null;
  const visitRow = focus ? queue.find((r) => r.visit_id === (reading?.visit_id ?? focus.visit_id)) ?? null : null;
  const expected = row?.expected_kg ?? visitRow?.expected_kg ?? focus?.expected_kg ?? null;
  const pct = reading ? (row ? row.pct : localPct(reading.weight_kg, expected)) : null;
  const status: WeightStatus | null = reading ? (row?.weight_status ?? localStatus(pct)) : null;
  const held = reading ? (row ? row.held : reading.held) : false;
  const petDue = focus ? due[focus.pet_id] ?? [] : [];
  const dueNow = petDue.filter((d) => d.status === "overdue" || d.status === "due_soon");

  /* ---------- scale status ---------- */
  const device = devices.find((d) => d.id === deviceId) ?? null;
  const deviceName = device?.name ?? deviceId;
  const lastSeen = deviceId ? seen[deviceId] ?? null : null;
  const online = now !== null && lastSeen !== null && now - lastSeen <= ONLINE_MS;
  const signal = deviceId ? rssi[deviceId] ?? null : null;

  /* ---------- actions ---------- */
  async function act(body: { action: "confirm" } | { action: "reweigh" } | { action: "reassign"; pet_id: number }) {
    if (!reading) return;
    setBusy(true);
    setMsg(null);
    try {
      await sendJson(`/api/measurements/${encodeURIComponent(reading.measurement_id)}/action`, body);
      if (body.action === "confirm") {
        setConfirmed(reading.measurement_id);
        setReading({ ...reading, held: false });
        setMsg({ tone: "ok", text: held ? "Reading confirmed and released. The flag is resolved." : "Reading confirmed." });
      } else if (body.action === "reweigh") {
        setReading(null);
        setLive(null);
        setWaiting(true);
        setMsg({ tone: "ok", text: "Reading discarded. Put the pet back on the scale." });
      } else {
        const to = pets.find((p) => p.id === body.pet_id);
        setReading({ ...reading, pet_id: body.pet_id });
        setFocus({ pet_id: body.pet_id, visit_id: null, uid: null, at: reading.at, expected_kg: null });
        setReassignOpen(false);
        setReassignTo("");
        setMsg({ tone: "ok", text: `Reading moved to ${to?.name ?? "the other pet"}.` });
      }
      router.refresh();
    } catch (e) {
      setMsg({ tone: "bad", text: e instanceof Error ? e.message : "Could not update the reading." });
    } finally {
      setBusy(false);
    }
  }

  async function linkTag(e: FormEvent) {
    e.preventDefault();
    if (!unknown || !linkTo) return;
    setBusy(true);
    setMsg(null);
    try {
      await sendJson("/api/tags/assign", { uid: unknown.uid, pet_id: Number(linkTo) });
      const to = pets.find((p) => String(p.id) === linkTo);
      setMsg({ tone: "ok", text: `Tag ${unknown.uid} linked to ${to?.name ?? "the pet"}. Tap the tag again to weigh.` });
      setUnknown(null);
      setLinkTo("");
      router.refresh();
    } catch (err) {
      setMsg({ tone: "bad", text: err instanceof Error ? err.message : "Could not link the tag." });
    } finally {
      setBusy(false);
    }
  }

  /* ---------- card state chip ---------- */
  let stateChip: ReactNode = null;
  if (unknown) stateChip = <Chip tone="bad" icon={Nfc}>Unknown tag</Chip>;
  else if (waiting && !live) stateChip = <Chip tone="info" icon={Clock}>Waiting for a new reading</Chip>;
  else if (reading && held) stateChip = <Chip tone="bad" icon={OctagonAlert}>Held for checking</Chip>;
  else if (reading) stateChip = <Chip tone="ok" icon={CheckCircle2}>{confirmed === reading.measurement_id ? "Confirmed" : "Saved"}</Chip>;
  else if (live) stateChip = <Chip tone="info" icon={Scale}>{live.stable ? "Steady" : "Weighing"}</Chip>;
  else if (focus) stateChip = <Chip tone="teal" icon={Nfc}>Tag scanned</Chip>;

  const cardTime = unknown?.at ?? reading?.at ?? focus?.at ?? null;
  const shownWeight = reading?.weight_kg ?? live?.weight_kg ?? null;
  const otherPets = pets.filter((p) => p.id !== reading?.pet_id);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Live Intake" description="Scan and verify the pet’s weight and information." className="mb-0" />

      {/* Scale status */}
      <div className="flex items-center gap-3 rounded-[20px] border border-line bg-head px-4 py-3.5 shadow-[var(--card-shadow)] sm:gap-4 sm:px-5 sm:py-4">
        <Scale aria-hidden="true" strokeWidth={1.6} className="size-6 shrink-0 text-head-ink sm:size-[26px]" />
        {deviceId ? (
          <div className="flex min-w-0 flex-1 flex-col gap-0.5 md:flex-row md:items-center md:gap-2.5">
            <p className="flex min-w-0 items-center gap-x-2.5 text-base text-ink sm:text-[17px]">
              <span className="truncate font-semibold text-head-ink">{deviceName}</span>
              <span aria-hidden="true" className="text-muted">·</span>
              <span className={cn("inline-flex shrink-0 items-center gap-1.5 font-medium", online ? "text-info" : lastSeen ? "text-bad" : "text-muted")}>
                <span aria-hidden="true" className={cn("size-2 rounded-full", online ? "bg-info" : lastSeen ? "bg-bad" : "bg-muted")} />
                {online ? "Online" : "Offline"}
              </span>
            </p>
            <span aria-hidden="true" className="hidden text-muted md:inline">·</span>
            <p data-num className="truncate text-sm text-muted md:text-[17px] md:text-ink">
              {lastSeen === null ? "Never seen" : now === null ? "Last seen –" : `Last seen ${timeAgo(lastSeen, now)}`}
            </p>
          </div>
        ) : (
          <p className="min-w-0 flex-1 text-sm text-muted">No scale has connected yet.</p>
        )}
        {deviceId ? (
          <span
            className={cn("inline-flex shrink-0 items-center gap-2 text-sm", online ? "text-ok" : "text-muted")}
            title={signal === null ? "No Wi-Fi report" : `${signal} dBm`}
          >
            {online ? <Wifi aria-hidden="true" size={22} strokeWidth={2} /> : <WifiOff aria-hidden="true" size={20} strokeWidth={1.8} />}
            <span className="sr-only sm:not-sr-only">
              {online && signal !== null ? `Wi-Fi ${wifiLabel(signal)?.toLowerCase()}` : "No Wi-Fi report"}
            </span>
          </span>
        ) : null}
      </div>

      <div className="grid items-stretch gap-5 xl:grid-cols-2">
        {/* Current scan / reading */}
        <section aria-labelledby="current-title" className="flex flex-col rounded-[24px] border border-line bg-panel p-5 shadow-[var(--card-shadow)] md:p-7">
          <div className="flex items-center justify-between gap-3">
            <h2 id="current-title" className="text-sm font-medium text-muted">
              {reading && latest && reading.measurement_id === latest.measurement_id && !focus?.uid ? "Latest reading today" : "On the scale"}
            </h2>
            <div className="flex items-center gap-2">
              {stateChip}
              {cardTime ? (
                <time data-num dateTime={cardTime} className="text-xs text-muted">
                  {fmtTime(cardTime)}
                </time>
              ) : null}
            </div>
          </div>

          {unknown ? (
            <div role="alert" className="mt-4 flex flex-col gap-4">
              <div className="flex items-start gap-4">
                <span className="grid size-16 shrink-0 place-items-center rounded-[20px] border border-bad/30 bg-bad/10 text-bad">
                  <Nfc aria-hidden="true" size={26} strokeWidth={1.6} />
                </span>
                <div className="min-w-0">
                  <p className="text-[26px] font-medium leading-tight tracking-[-0.02em] text-ink">
                    Unknown tag <span data-num className="font-mono text-[22px]">{unknown.uid}</span>
                  </p>
                  <p className="mt-1 text-sm text-muted">
                    This tag is not linked to any pet, so no weight will be saved.{" "}
                    {canLinkTags ? "Link it to a pet below, or from Flags." : "Ask an admin to link it to the pet. It is listed under Flags."}
                  </p>
                </div>
              </div>
              {canLinkTags ? (
                <form onSubmit={linkTag} className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <label htmlFor="link-pet" className="sr-only">
                    Pet to link this tag to
                  </label>
                  <div className="sm:min-w-[240px] sm:flex-1">
                    <Select id="link-pet" value={linkTo} onChange={(e) => setLinkTo(e.target.value)} disabled={busy}>
                      <option value="">Choose a pet</option>
                      {pets.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.species}, {p.owner_name}){p.tag_uids.length ? " · has a tag" : ""}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <Button type="submit" disabled={busy || !linkTo}>
                    <Nfc aria-hidden="true" />
                    {busy ? "Linking" : "Link tag"}
                  </Button>
                  <Link href="/app/flags" className={buttonClass({ variant: "ghost" })}>
                    Open Flags
                  </Link>
                </form>
              ) : (
                <div>
                  <Link href="/app/flags" className={buttonClass({ variant: "secondary" })}>
                    Open Flags
                  </Link>
                </div>
              )}
            </div>
          ) : !focus ? (
            <EmptyState title="No pet on the scale" className="flex-1 justify-center py-10">
              Tap the pet&apos;s tag on the reader. The pet, the weight and anything due show up here.
            </EmptyState>
          ) : (
            <>
              <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-center">
                <PetAvatar
                  petId={focus.pet_id}
                  name={pet?.name ?? "Pet"}
                  species={pet?.species ?? "cat"}
                  photoUpdatedAt={pet?.photo_updated_at ?? null}
                  className="size-32 rounded-[22px] sm:size-44"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-3">
                    <Link href={`/app/pets/${focus.pet_id}`} className="text-[40px] font-bold leading-none tracking-[-0.03em] text-ink hover:underline">
                      {pet?.name ?? `Pet #${focus.pet_id}`}
                    </Link>
                    {focus.uid ?? pet?.tag_uids[0] ? (
                      <span data-num title="Tag" className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-3 font-mono text-[13px] text-ink">
                        <Nfc aria-hidden="true" size={14} strokeWidth={1.7} />
                        {focus.uid ?? pet?.tag_uids[0]}
                      </span>
                    ) : null}
                  </div>
                  <ul className="mt-4 flex flex-col gap-2.5 text-[16px] text-ink">
                    {pet ? (
                      <li className="flex items-center gap-2">
                        <SpeciesIcon species={pet.species} className="h-5 w-5 text-warn-ink" />
                        {pet.species === "cat" ? "Cat" : "Dog"}
                        {pet.breed ? ` \u2022 ${pet.breed}` : ""}
                      </li>
                    ) : null}
                    {pet ? (
                      <li className="flex items-center gap-2">
                        <User aria-hidden="true" size={20} strokeWidth={1.6} className="text-ink/80" />
                        <span className="truncate">Owner: {pet.owner_name}</span>
                      </li>
                    ) : null}
                    {cardTime ? (
                      <li className="flex items-center gap-2">
                        <Clock aria-hidden="true" size={20} strokeWidth={1.6} className="text-ink/80" />
                        Scan time: <time data-num dateTime={cardTime}>{fmtTime(cardTime)}</time>
                      </li>
                    ) : null}
                  </ul>
                </div>
              </div>

              {/* Weight */}
              <div className="mt-6 grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <div className={cn("flex flex-wrap items-end justify-between gap-x-6 gap-y-3 rounded-[18px] px-5 py-4", held ? "bg-bad/8" : "bg-surface")}>
                <div>
                  <p className="text-[15px] text-ink/75">
                    {reading ? (held ? "Held weight" : "Saved weight") : live ? "Live weight" : waiting ? "Waiting for a new reading" : "Weight"}
                  </p>
                  <p data-num aria-live="polite" className={cn("mt-1 text-[48px] font-bold leading-none tracking-[-0.03em]", shownWeight === null ? "text-muted" : "text-ink")}>
                    {shownWeight === null ? "–" : shownWeight.toFixed(2)}
                    <span className="ml-1.5 text-lg text-muted">kg</span>
                  </p>
                </div>
                <div className="flex flex-col items-start gap-2 sm:items-end">
                  {live && !reading ? <PawGlyph count={live.stable_count} stable={live.stable} size={24} withLabel /> : null}
                  {reading && status ? <WeightBadge status={status} pct={pct} /> : null}
                </div>
              </div>
              <div className="rounded-[18px] bg-surface px-5 py-4">
                <p className="text-[15px] text-ink/75">Last visit weight</p>
                <p data-num className="mt-1 text-[34px] font-bold leading-none tracking-[-0.02em] text-ink">
                  {expected === null ? <span className="text-[20px] font-medium text-muted">First weigh-in</span> : kg(expected)}
                </p>
              </div>
              </div>

              {/* Flag banner */}
              {reading && held && pct !== null ? (
                <div role="alert" className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-[18px] bg-bad/12 px-5 py-4">
                  <p className="flex items-center gap-3 text-[26px] font-bold text-bad">
                    <TriangleAlert aria-hidden="true" size={34} strokeWidth={1.9} className="shrink-0" />
                    Check Pet
                  </p>
                  <div className="text-[15px] text-ink">
                    <p className="font-semibold">
                      <span data-num className="font-bold">{pctText(pct)}</span> vs last visit (expected <span data-num>{kg(expected)}</span>)
                    </p>
                    <p className="mt-0.5 text-muted">The reading is held until you confirm, reassign or re-weigh.</p>
                  </div>
                </div>
              ) : reading && status === "flag" && pct !== null ? (
                <p className="mt-3 text-sm text-muted">
                  <span data-num>{pctText(pct)}</span> vs last visit (expected <span data-num>{kg(expected)}</span>). Confirmed by staff.
                </p>
              ) : reading && status === "watch" && pct !== null ? (
                <div className="mt-3 flex items-start gap-3 rounded-[18px] bg-warn/15 px-5 py-4">
                  <AlertTriangle aria-hidden="true" size={20} strokeWidth={1.8} className="mt-0.5 shrink-0 text-warn-ink" />
                  <div className="text-sm text-ink">
                    <p className="font-semibold text-warn-ink">
                      Weight watch: <span data-num>{pctText(pct)}</span> vs last visit
                    </p>
                    <p className="mt-0.5 text-muted">
                      Expected <span data-num>{kg(expected)}</span>. Saved; mention it to the vet.
                    </p>
                  </div>
                </div>
              ) : null}

              {/* Actions */}
              <div className="mt-6 grid gap-3 sm:grid-cols-3 [&_button]:h-14 [&_button]:rounded-[16px] [&_button]:text-[18px] [&_button]:font-semibold [&_svg]:!size-6">
                <Button onClick={() => act({ action: "confirm" })} disabled={!reading || busy || confirmed === reading.measurement_id}>
                  <Check aria-hidden="true" />
                  {reading && confirmed === reading.measurement_id ? "Confirmed" : "Confirm"}
                </Button>
                <Button
                  variant="secondary"
                  className="border-2 border-accent text-accent"
                  onClick={() => setReassignOpen((o) => !o)}
                  disabled={!reading || busy}
                  aria-expanded={reassignOpen}
                  aria-controls="reassign-panel"
                >
                  <ArrowLeftRight aria-hidden="true" />
                  Reassign
                </Button>
                <Button variant="secondary" className="border-2 border-accent text-accent" onClick={() => act({ action: "reweigh" })} disabled={!reading || busy}>
                  <RotateCcw aria-hidden="true" />
                  Re-weigh
                </Button>
              </div>
              {!reading && !live ? (
                <p className="mt-2 text-xs text-muted">
                  {waiting ? "The buttons come back once the scale saves the new weight." : "The buttons work once the scale saves a weight."}
                </p>
              ) : null}

              {reassignOpen && reading ? (
                <form
                  id="reassign-panel"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (reassignTo) void act({ action: "reassign", pet_id: Number(reassignTo) });
                  }}
                  className="mt-3 flex flex-col gap-2 rounded-[20px] border border-line p-3 sm:flex-row sm:items-center"
                >
                  <label htmlFor="reassign-pet" className="text-sm text-ink sm:shrink-0">
                    Move <span data-num>{kg(reading.weight_kg)}</span> to
                  </label>
                  <div className="sm:flex-1">
                    <Select id="reassign-pet" value={reassignTo} onChange={(e) => setReassignTo(e.target.value)} disabled={busy}>
                      <option value="">Choose the right pet</option>
                      {otherPets.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.species}, {p.owner_name})
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="flex gap-2">
                    <Button type="submit" disabled={busy || !reassignTo}>
                      Move reading
                    </Button>
                    <Button variant="ghost" onClick={() => setReassignOpen(false)} disabled={busy}>
                      Cancel
                    </Button>
                  </div>
                </form>
              ) : null}

              {/* Due for this pet */}
              <div className="mt-3">
                <p className="sr-only">Due for {pet?.name ?? "this pet"}</p>
                <div className="flex flex-col gap-2">
                  {dueNow.length > 0 ? (
                    dueNow.map((d) => (
                      <p
                        key={d.name}
                        className={cn(
                          "flex items-center gap-3 rounded-[18px] px-5 py-3.5 text-[19px] font-semibold",
                          d.status === "overdue" ? "bg-bad/12 text-bad" : "bg-warn/15 text-warn-ink",
                        )}
                      >
                        <CalendarDays aria-hidden="true" size={26} strokeWidth={1.7} />
                        {d.name} {d.status === "overdue" ? "Overdue" : "Due Soon"}
                      </p>
                    ))
                  ) : petDue.some((d) => d.status === "up_to_date") ? (
                    <DueBadge status="up_to_date">All up to date</DueBadge>
                  ) : (
                    <span className="text-sm text-muted">No vaccines or tests on record.</span>
                  )}
                </div>
              </div>
            </>
          )}

          {msg ? (
            <p
              role={msg.tone === "bad" ? "alert" : "status"}
              className={cn("mt-4 flex items-center gap-2 text-sm", msg.tone === "bad" ? "text-bad" : "text-ok")}
            >
              {msg.tone === "bad" ? <OctagonAlert aria-hidden="true" size={16} /> : <CheckCircle2 aria-hidden="true" size={16} />}
              {msg.text}
            </p>
          ) : null}
        </section>

        {/* Today's scans */}
        <Card
          padded={false}
          className="flex flex-col"
          bodyClassName="flex flex-1 flex-col"
          title={
            <>
              Today&apos;s scans <span data-num className="ml-1 text-muted">{queue.length}</span>
            </>
          }
          actions={
            <Link href="/app/visits" className="text-xs text-muted hover:text-ink">
              Vet queue
            </Link>
          }
        >
          {queue.length === 0 ? (
            <EmptyState title="No scans yet today" className="flex-1 justify-center">Each pet shows up here after its tag is tapped.</EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {[...queue].reverse().map((q) => {
                const current = !unknown && focus?.pet_id === q.pet_id && (reading?.visit_id ?? focus.visit_id ?? q.visit_id) === q.visit_id;
                return (
                  <li key={q.visit_id}>
                    <Link
                      href={`/app/visits/${q.visit_id}`}
                      aria-current={current ? "true" : undefined}
                      className={cn("flex items-start gap-3 px-4 py-3 transition-colors duration-150 hover:bg-surface", current && "bg-mint/40")}
                    >
                      <span data-num className="mt-3 w-6 shrink-0 text-center text-sm font-medium text-muted" title="Queue number">
                        {q.queue_no}
                      </span>
                      <PetAvatar petId={q.pet_id} name={q.pet_name} species={q.species} photoUpdatedAt={q.photo_updated_at} className="size-11 rounded-[14px]" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="truncate font-medium text-ink">{q.pet_name}</span>
                          <span data-num className="shrink-0 text-[15px] text-ink">
                            {kg(q.weight_kg)}
                          </span>
                        </div>
                        <p className="truncate text-xs text-muted">
                          <time data-num dateTime={q.captured_at ?? q.opened_at}>{fmtTime(q.captured_at ?? q.opened_at)}</time> · {q.owner_name}
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          <WeightBadge status={q.weight_status} pct={q.pct} />
                          {q.held ? <Chip tone="bad">Held</Chip> : null}
                          <DueSummaryBadge due={q.due} />
                          <StageBadge stage={q.stage} />
                        </div>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
