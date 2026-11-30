"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Line, LineChart, ResponsiveContainer, XAxis, YAxis } from "recharts";
import { CheckCircle2, Plus, Scale } from "lucide-react";
import type { IntakeState, ScanFound, TareMode } from "@/contracts/device";
import type { BusEvent } from "@/lib/bus";
import {
  Button,
  Card,
  EmptyState,
  Field,
  Num,
  PageHeader,
  PawGlyph,
  Select,
  SpeciesIcon,
  SpeciesRuler,
  StatusBadge,
} from "@/components/app";

type PetOption = {
  id: number;
  name: string;
  species: "cat" | "dog";
  last_weight_kg: number | null;
  assignedTagCount?: number;
};

type SamplePoint = {
  t: number;
  weight_kg: number;
};

type SaveInfo = {
  measurement_id: string;
  weight_kg: number;
  tare_mode: TareMode;
  at: string;
};

const WINDOW_MS = 30_000;

function stateTone(state: IntakeState): "ok" | "warn" | "bad" | "idle" {
  switch (state) {
    case "SAVED":
    case "STABLE":
      return "ok";
    case "WEIGHING":
    case "SAVING":
    case "PET_SHOWN":
    case "LOOKUP":
      return "warn";
    case "FAILED":
      return "bad";
    default:
      return "idle";
  }
}

function stateLabel(state: IntakeState): string {
  switch (state) {
    case "BOOT_CHECK":
      return "Boot check";
    case "READY":
      return "Ready";
    case "LOOKUP":
      return "Looking up tag";
    case "PET_SHOWN":
      return "Pet identified";
    case "WEIGHING":
      return "Weighing";
    case "STABLE":
      return "Ready to save";
    case "SAVING":
      return "Saving";
    case "SAVED":
      return "Saved";
    case "FAILED":
      return "Save failed";
  }
}

export function LiveIntakeClient({ pets }: { pets: PetOption[] }) {
  const [connected, setConnected] = useState(false);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [intakeState, setIntakeState] = useState<IntakeState>("READY");
  const [weightKg, setWeightKg] = useState<number | null>(null);
  const [stable, setStable] = useState(false);
  const [stableCount, setStableCount] = useState(0);
  const [samples, setSamples] = useState<SamplePoint[]>([]);

  const [activePet, setActivePet] = useState<ScanFound | null>(null);
  const [unknownUid, setUnknownUid] = useState<string | null>(null);
  const [selectedPetId, setSelectedPetId] = useState<string>("");
  const [assignBusy, setAssignBusy] = useState(false);
  const [assignMsg, setAssignMsg] = useState<string | null>(null);
  const [assignErr, setAssignErr] = useState<string | null>(null);
  const [lastSaved, setLastSaved] = useState<SaveInfo | null>(null);

  useEffect(() => {
    const es = new EventSource("/api/stream");
    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);
    es.onmessage = (msg) => {
      try {
        const ev = JSON.parse(msg.data) as BusEvent;
        if (ev.type === "heartbeat") {
          setDeviceId(ev.device_id);
          setIntakeState(ev.state);
        } else if (ev.type === "scan") {
          setDeviceId(ev.device_id);
          setLastSaved(null);
          setAssignMsg(null);
          setAssignErr(null);
          if (ev.pet) {
            setActivePet(ev.pet);
            setUnknownUid(null);
            setIntakeState("PET_SHOWN");
            setWeightKg(null);
            setStable(false);
            setStableCount(0);
            setSamples([]);
          } else {
            setActivePet(null);
            setUnknownUid(ev.uid);
            setWeightKg(null);
            setStable(false);
            setStableCount(0);
            setSamples([]);
          }
        } else if (ev.type === "live") {
          const now = Date.now();
          setDeviceId(ev.device_id);
          setIntakeState(ev.state);
          if (ev.state === "READY") {
            setActivePet(null);
            setUnknownUid(null);
          }
          if (ev.pet_id) {
            setActivePet((curr) => {
              if (curr && curr.pet_id === ev.pet_id) return curr;
              const matched = pets.find((p) => p.id === ev.pet_id);
              if (matched) {
                return {
                  pet_id: matched.id,
                  name: matched.name,
                  species: matched.species,
                  visit_id: 0,
                  last_weight_kg: matched.last_weight_kg,
                };
              }
              return curr;
            });
          }
          setWeightKg(ev.weight_kg);
          setStable(ev.stable);
          setStableCount(ev.stable_count);
          setSamples((prev) => [...prev.filter((p) => now - p.t <= WINDOW_MS), { t: now, weight_kg: ev.weight_kg }]);
        } else if (ev.type === "saved") {
          setIntakeState("SAVED");
          setLastSaved({
            measurement_id: ev.measurement_id,
            weight_kg: ev.weight_kg,
            tare_mode: ev.tare_mode,
            at: ev.at,
          });
        }
      } catch {
        // Ignore malformed SSE payloads
      }
    };
    return () => {
      es.close();
      setConnected(false);
    };
  }, []);

  const weightDelta = useMemo(() => {
    if (!activePet || activePet.last_weight_kg === null || weightKg === null) return null;
    return Number((weightKg - activePet.last_weight_kg).toFixed(3));
  }, [activePet, weightKg]);

  const handleAssignTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unknownUid || !selectedPetId) return;
    setAssignBusy(true);
    setAssignErr(null);
    setAssignMsg(null);
    try {
      const res = await fetch("/api/tags/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid: unknownUid, pet_id: Number(selectedPetId) }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setAssignErr(body.error ?? "Failed to assign tag.");
      } else {
        const chosen = pets.find((p) => String(p.id) === selectedPetId);
        setAssignMsg(`Tag ${unknownUid} assigned to ${chosen?.name ?? "pet"}. Tap the tag again to weigh.`);
        setUnknownUid(null);
      }
    } catch {
      setAssignErr("Network error while assigning tag.");
    } finally {
      setAssignBusy(false);
    }
  };

  const availablePets = useMemo(() => {
    return pets.filter((p) => p.assignedTagCount === undefined || p.assignedTagCount === 0);
  }, [pets]);

  const hasSession = Boolean(activePet || unknownUid || weightKg !== null || lastSaved);

  const liveAnnouncement = useMemo(() => {
    if (unknownUid) return `Unknown NFC tag ${unknownUid} scanned. Register this tag.`;
    if (intakeState === "FAILED") return "Save failed. Press confirm on the scale to retry.";
    if (lastSaved) return `Saved ${lastSaved.weight_kg.toFixed(2)} kilograms.`;
    if ((intakeState === "STABLE" || stable) && weightKg !== null) {
      return `Ready to save: weight settled at ${weightKg.toFixed(2)} kilograms. Press confirm button on scale.`;
    }
    if (activePet) return `Active patient ${activePet.name}, ${activePet.species}.`;
    return "";
  }, [unknownUid, intakeState, stable, lastSaved, weightKg, activePet]);

  const handleClearSession = () => {
    setActivePet(null);
    setUnknownUid(null);
    setWeightKg(null);
    setStable(false);
    setStableCount(0);
    setSamples([]);
    setLastSaved(null);
    setAssignMsg(null);
    setAssignErr(null);
    setIntakeState("READY");
  };

  return (
    <div className="space-y-6">
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>
      <PageHeader
        title="Live intake"
        description="Real-time readings and tag scans from the intake scale."
        actions={
          <div className="flex items-center gap-2">
            {deviceId ? (
              <span data-num className="font-mono text-xs text-muted">
                {deviceId}
              </span>
            ) : null}
            <StatusBadge tone={connected ? "ok" : "warn"}>{connected ? "Stream live" : "Reconnecting"}</StatusBadge>
            {hasSession ? (
              <Button variant="ghost" type="button" onClick={handleClearSession}>
                Clear
              </Button>
            ) : null}
          </div>
        }
      />

      {assignMsg ? (
        <Card className="border-ok/40 bg-panel">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink">{assignMsg}</p>
            <div className="flex items-center gap-2">
              <StatusBadge tone="ok">Tag registered</StatusBadge>
              <Button variant="ghost" type="button" onClick={() => setAssignMsg(null)}>
                Dismiss
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      {intakeState === "FAILED" ? (
        <Card role="alert" className="border-bad/40 bg-panel">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-bad">Scale save failed</h2>
              <p className="text-sm text-muted">
                The last measurement was not recorded. Press confirm on the intake scale to retry with the same ID.
              </p>
            </div>
            <StatusBadge tone="bad">Retry on scale</StatusBadge>
          </div>
        </Card>
      ) : null}

      {unknownUid ? (
        <Card role="alert">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <StatusBadge tone="warn">Unknown tag — Register</StatusBadge>
                <span data-num className="font-mono text-sm font-medium text-ink">
                  {unknownUid}
                </span>
              </div>
              <h2 className="text-base font-semibold text-ink">Register this tag</h2>
              <p className="text-sm text-muted">
                Link this NFC UID to an existing pet record, then tap the tag again, or{" "}
                <Link href="/app/pets" className="text-accent underline underline-offset-4">
                  add a new pet
                </Link>
                .
              </p>
            </div>
            {availablePets.length === 0 ? (
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm text-muted">All clinic pets have assigned tags.</p>
                <Link
                  href="/app/pets?new=true"
                  className="inline-flex h-9 items-center gap-2 rounded-md border border-line bg-panel px-3 text-xs font-medium text-ink hover:border-accent hover:text-accent transition-colors"
                >
                  <Plus className="h-4 w-4 text-accent" />
                  <span>Register new pet</span>
                </Link>
                <Button variant="ghost" type="button" onClick={() => setUnknownUid(null)}>
                  Dismiss
                </Button>
              </div>
            ) : (
              <form onSubmit={handleAssignTag} className="flex flex-wrap items-end gap-3">
                <Field label="Pet" id="assign-pet">
                  <Select
                    value={selectedPetId}
                    onChange={(e) => {
                      if (e.target.value === "__new__") {
                        window.location.href = "/app/pets?new=true";
                        return;
                      }
                      setSelectedPetId(e.target.value);
                    }}
                    disabled={assignBusy}
                  >
                    <option value="">Select a pet...</option>
                    {availablePets.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.species})
                      </option>
                    ))}
                    <option value="__new__">+ Register new pet...</option>
                  </Select>
                </Field>
                <Button type="submit" disabled={assignBusy || !selectedPetId}>
                  {assignBusy ? "Assigning..." : "Assign tag"}
                </Button>
                <Button variant="ghost" type="button" onClick={() => setUnknownUid(null)} disabled={assignBusy}>
                  Dismiss
                </Button>
              </form>
            )}
          </div>
          {assignErr ? <p className="mt-2 text-xs text-bad">{assignErr}</p> : null}
        </Card>
      ) : null}

      {intakeState === "STABLE" || (stable && weightKg !== null) ? (
        <Card role="status" className="border-ok/40 bg-panel shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-ok/40 bg-ok/10 text-ok">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-ink">Ready to save</h2>
                  <StatusBadge tone="ok">Steady</StatusBadge>
                </div>
                <p className="text-sm text-muted">
                  Weight settled at <Num value={weightKg} unit="kg" digits={2} className="font-semibold text-ink" />. Press the confirm button on the intake scale to save.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge tone="ok">Press button on scale</StatusBadge>
            </div>
          </div>
        </Card>
      ) : null}

      {!hasSession ? (
        <Card>
          <EmptyState icon={Scale} title="No pet on the scale. Tap a tag to start." />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-xs font-medium uppercase tracking-wider text-muted">Current reading</h2>
                <div className="mt-1 text-5xl font-semibold tracking-tight text-ink">
                  <Num value={weightKg} unit="kg" digits={2} />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {lastSaved?.tare_mode === "carrier" ? <StatusBadge tone="warn">Carrier tare</StatusBadge> : null}
                <StatusBadge tone={stateTone(intakeState)}>{stateLabel(intakeState)}</StatusBadge>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-4">
              <PawGlyph count={stableCount} stable={stable} size={28} withLabel />
              {lastSaved ? (
                <div className="text-right text-xs text-muted">
                  <span>Saved </span>
                  <Num value={lastSaved.weight_kg} unit="kg" digits={2} className="font-medium text-ink" />
                  <span> · </span>
                  <span data-num className="font-mono text-ink">
                    {lastSaved.measurement_id}
                  </span>
                </div>
              ) : null}
            </div>

            <SpeciesRuler species={activePet?.species ?? "dog"} weightKg={weightKg} />

            <div className="border-t border-line pt-4">
              <div className="mb-2 flex items-center justify-between text-xs text-muted">
                <span>Last 30 seconds</span>
                <span data-num>{samples.length} samples</span>
              </div>
              <div className="h-32 w-full">
                {samples.length > 1 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={samples}>
                      <XAxis dataKey="t" hide domain={["dataMin", "dataMax"]} />
                      <YAxis hide domain={["auto", "auto"]} />
                      <Line
                        type="monotone"
                        dataKey="weight_kg"
                        stroke="var(--color-accent)"
                        strokeWidth={2}
                        dot={false}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center rounded-md border border-dashed border-line text-xs text-muted">
                    Waiting for live samples...
                  </div>
                )}
              </div>
            </div>
          </Card>

          <Card className="space-y-4">
            <h2 className="text-xs font-medium uppercase tracking-wider text-muted">Active patient</h2>
            {activePet ? (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-md border border-line bg-bg">
                    <SpeciesIcon species={activePet.species} className="h-5 w-5 text-accent" />
                  </div>
                  <div>
                    <h2 className="text-lg font-semibold text-ink">{activePet.name}</h2>
                    <p className="text-xs capitalize text-muted">
                      {activePet.species} · Visit <span data-num>#{activePet.visit_id}</span>
                    </p>
                  </div>
                </div>

                <dl className="space-y-2 border-t border-line pt-4 text-sm">
                  <div className="flex items-center justify-between">
                    <dt className="text-muted">Previous weight</dt>
                    <dd className="font-medium text-ink">
                      <Num value={activePet.last_weight_kg} unit="kg" digits={2} />
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-muted">Change</dt>
                    <dd className="font-medium text-ink">
                      {weightDelta === null ? (
                        <Num value={null} />
                      ) : (
                        <span data-num className="text-ink">
                          {weightDelta > 0 ? "+" : ""}
                          <Num value={weightDelta} unit="kg" digits={2} />
                        </span>
                      )}
                    </dd>
                  </div>
                </dl>
              </div>
            ) : (
              <p className="text-sm text-muted">No patient selected for this reading.</p>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
