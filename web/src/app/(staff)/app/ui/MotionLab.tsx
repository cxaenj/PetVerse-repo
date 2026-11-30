"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Button, Num, PawGlyph } from "@/components/app";
import { cn } from "@/components/app/cn";
import {
  DecelerationRate,
  SPRINGS,
  Spring,
  SpringAnimator,
  TIMING,
  VelocityTracker,
  nearestTarget,
  project,
  rubberBandClamp,
} from "@/lib/motion";

const PRESETS = {
  smooth: SPRINGS.smooth,
  snappy: SPRINGS.snappy,
  bouncy: SPRINGS.bouncy,
  interactive: SPRINGS.interactive,
  "Core Animation": SPRINGS.coreAnimation,
} satisfies Record<string, Spring>;
type PresetName = keyof typeof PRESETS;

const PUCK = 44;
const W = 320;
const H = 150;
const T_MAX = 1.2;
const Y_MIN = -0.05;
const Y_MAX = 1.15;

function curvePath(f: (t: number) => number) {
  const pts: string[] = [];
  for (let i = 0; i <= 160; i++) {
    const t = (i / 160) * T_MAX;
    const y = Math.min(Y_MAX, Math.max(Y_MIN, f(t)));
    pts.push(`${((t / T_MAX) * W).toFixed(1)},${(H - ((y - Y_MIN) / (Y_MAX - Y_MIN)) * H).toFixed(1)}`);
  }
  return `M${pts.join("L")}`;
}

/** Spring presets: curve, parameters, and a puck you can interrupt mid-flight. */
function SpringExplorer() {
  const [name, setName] = useState<PresetName>("snappy");
  const spring = PRESETS[name];
  const trackRef = useRef<HTMLDivElement>(null);
  const puckRef = useRef<HTMLDivElement>(null);
  const anim = useRef<SpringAnimator | null>(null);
  const [right, setRight] = useState(false);

  useEffect(() => {
    const a = new SpringAnimator(0, {
      spring: SPRINGS.snappy,
      precision: 0.05,
      onUpdate: (v) => {
        if (puckRef.current) puckRef.current.style.transform = `translateX(${v}px)`;
      },
    });
    anim.current = a;
    return () => a.stop();
  }, []);

  const toggle = () => {
    const track = trackRef.current;
    if (!track || !anim.current) return;
    const next = !right;
    setRight(next);
    anim.current.to(next ? track.clientWidth - PUCK : 0, { spring });
  };

  const settle = useMemo(() => spring.settlingDuration(), [spring]);
  const ghosts = (Object.keys(PRESETS) as PresetName[]).filter((n) => n !== name);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div>
        <div role="group" aria-label="Spring preset" className="mb-4 flex flex-wrap gap-1.5">
          {(Object.keys(PRESETS) as PresetName[]).map((n) => (
            <Button key={n} size="sm" variant={n === name ? "primary" : "secondary"} aria-pressed={n === name} onClick={() => setName(n)}>
              {n}
            </Button>
          ))}
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full overflow-visible" role="img" aria-label={`Progress over time for the ${name} spring`}>
          <line x1={0} x2={W} y1={H - ((1 - Y_MIN) / (Y_MAX - Y_MIN)) * H} y2={H - ((1 - Y_MIN) / (Y_MAX - Y_MIN)) * H} className="stroke-line" strokeDasharray="3 3" />
          {ghosts.map((n) => (
            <path key={n} d={curvePath((t) => PRESETS[n].progress(t))} className="fill-none stroke-muted/30" strokeWidth={1} />
          ))}
          <path d={curvePath((t) => TIMING.easeInEaseOut.at(Math.min(1, t / 0.5)))} className="fill-none stroke-muted" strokeWidth={1} strokeDasharray="2 3" />
          <path d={curvePath((t) => spring.progress(t))} className="fill-none stroke-accent" strokeWidth={2} />
          {Number.isFinite(spring.peakTime) && spring.peakTime < T_MAX ? (
            <circle cx={(spring.peakTime / T_MAX) * W} cy={H - ((1 + spring.overshoot - Y_MIN) / (Y_MAX - Y_MIN)) * H} r={3} className="fill-accent" />
          ) : null}
        </svg>
        <p className="mt-2 text-xs text-muted">
          0 to {T_MAX} s. Solid: {name}. Dotted: easeInEaseOut over 0.5 s. Faint: other presets. Dot: first overshoot peak.
        </p>
      </div>

      <div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
          <dt className="text-muted">Duration (2π/ω₀)</dt>
          <dd className="text-right"><Num value={spring.duration} unit="s" digits={3} /></dd>
          <dt className="text-muted">Bounce</dt>
          <dd className="text-right"><Num value={spring.bounce} digits={2} /></dd>
          <dt className="text-muted">Damping ratio ζ</dt>
          <dd className="text-right"><Num value={spring.dampingRatio} digits={3} /></dd>
          <dt className="text-muted">Stiffness k</dt>
          <dd className="text-right"><Num value={spring.stiffness} digits={1} /></dd>
          <dt className="text-muted">Damping c</dt>
          <dd className="text-right"><Num value={spring.damping} digits={2} /></dd>
          <dt className="text-muted">Peak overshoot</dt>
          <dd className="text-right"><Num value={spring.overshoot * 100} unit="%" digits={1} /></dd>
          <dt className="text-muted">Settling (ε 0.001)</dt>
          <dd className="text-right"><Num value={settle} unit="s" digits={3} /></dd>
        </dl>
        <div ref={trackRef} className="relative mt-5 h-11 rounded-md border border-line bg-surface">
          <div ref={puckRef} className="absolute left-0 top-0 grid place-items-center rounded-md bg-panel shadow-sm" style={{ width: PUCK, height: PUCK - 2 }}>
            <PawGlyph count={8} stable size={22} />
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between gap-3">
          <p className="text-xs text-muted">Press again mid-flight: the new spring keeps the current velocity.</p>
          <Button size="sm" variant="secondary" onClick={toggle}>{right ? "Send back" : "Send"}</Button>
        </div>
      </div>
    </div>
  );
}

const STOPS = ["Waiting", "On scale", "Saved"] as const;

/** Drag with rubber-band edges; a flick projects with UIScrollView deceleration and springs to a detent. */
function FlickToDetent() {
  const trackRef = useRef<HTMLDivElement>(null);
  const puckRef = useRef<HTMLDivElement>(null);
  const anim = useRef<SpringAnimator | null>(null);
  const tracker = useRef(new VelocityTracker());
  const drag = useRef<{ x: number; start: number } | null>(null);
  const [stop, setStop] = useState(0);
  const stopRef = useRef(0);
  const [release, setRelease] = useState<{ v: number; projected: number } | null>(null);

  const detents = () => {
    const w = trackRef.current?.clientWidth ?? 0;
    const max = Math.max(0, w - PUCK);
    return [0, max / 2, max];
  };

  useEffect(() => {
    const a = new SpringAnimator(0, {
      spring: SPRINGS.snappy,
      precision: 0.05,
      onUpdate: (v) => {
        if (puckRef.current) puckRef.current.style.transform = `translateX(${v}px)`;
      },
    });
    anim.current = a;
    const ro = new ResizeObserver(() => {
      if (!drag.current) a.jump(detents()[stopRef.current]);
    });
    if (trackRef.current) ro.observe(trackRef.current);
    return () => {
      a.stop();
      ro.disconnect();
    };
  }, []);

  const goTo = (i: number, velocity?: number) => {
    stopRef.current = i;
    setStop(i);
    anim.current?.to(detents()[i], { spring: SPRINGS.snappy, velocity });
  };

  const onDown = (e: PointerEvent) => {
    const a = anim.current;
    if (!a) return;
    a.stop();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, start: a.value };
    tracker.current.reset();
    tracker.current.add(a.value, e.timeStamp);
  };

  const onMove = (e: PointerEvent) => {
    const a = anim.current;
    const d = drag.current;
    if (!a || !d) return;
    const ds = detents();
    const x = rubberBandClamp(d.start + e.clientX - d.x, 0, ds[2], trackRef.current?.clientWidth ?? 1);
    a.jump(x);
    tracker.current.add(x, e.timeStamp);
  };

  const onUp = () => {
    const a = anim.current;
    if (!a || !drag.current) return;
    drag.current = null;
    const v = tracker.current.velocity();
    const ds = detents();
    const target = nearestTarget(a.value, v, ds, DecelerationRate.normal);
    setRelease({ v, projected: a.value + project(v, DecelerationRate.normal) });
    goTo(ds.indexOf(target), v);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") goTo(Math.min(2, stopRef.current + 1));
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") goTo(Math.max(0, stopRef.current - 1));
    else return;
    e.preventDefault();
  };

  return (
    <div>
      <div ref={trackRef} className="relative h-14 rounded-md border border-line bg-surface">
        {STOPS.map((label, i) => (
          <span
            key={label}
            className={cn(
              "pointer-events-none absolute top-1/2 -translate-y-1/2 text-xs",
              i === 0 ? "left-14" : i === 1 ? "left-1/2 ml-8" : "right-14",
              i === stop ? "text-ink" : "text-muted",
            )}
          >
            {label}
          </span>
        ))}
        <div
          ref={puckRef}
          role="slider"
          tabIndex={0}
          aria-label="Intake stage"
          aria-valuemin={0}
          aria-valuemax={2}
          aria-valuenow={stop}
          aria-valuetext={STOPS[stop]}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onKeyDown={onKey}
          className="absolute left-0 top-[5px] grid cursor-grab touch-none place-items-center rounded-md bg-panel shadow-sm active:cursor-grabbing"
          style={{ width: PUCK, height: PUCK }}
        >
          <PawGlyph count={stop * 4} stable={stop === 2} size={24} />
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm sm:max-w-sm">
        <dt className="text-muted">Release velocity</dt>
        <dd className="text-right"><Num value={release?.v ?? null} unit="px/s" digits={0} /></dd>
        <dt className="text-muted">Projected landing (r 0.998)</dt>
        <dd className="text-right"><Num value={release?.projected ?? null} unit="px" digits={0} /></dd>
      </dl>
      <p className="mt-2 text-xs text-muted">
        Drag past either end to feel the rubber band (c 0.55). Flick to throw: the release velocity is projected
        with UIScrollView&apos;s normal deceleration, the nearest stop wins, and the spring starts at that velocity.
        Arrow keys also work.
      </p>
    </div>
  );
}

export function MotionLab() {
  return (
    <div className="grid gap-8">
      <SpringExplorer />
      <FlickToDetent />
    </div>
  );
}
