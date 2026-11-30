import { describe, expect, it } from "vitest";
import {
  CubicBezier,
  DecelerationRate,
  SPRINGS,
  Spring,
  SpringAnimator,
  TIMING,
  VelocityTracker,
  decay,
  decayDuration,
  nearestTarget,
  normalizedVelocity,
  project,
  rubberBand,
  rubberBandClamp,
  springToCss,
} from "@/lib/motion";

const REGIMES = {
  underdamped: Spring.fromDuration(0.5, 0.4),
  critical: Spring.fromDuration(0.5, 0),
  overdamped: Spring.fromDuration(0.5, -0.5),
};

describe("spring parameterisation (WWDC23 Animate with springs)", () => {
  it("duration/bounce maps to k = (2π/d)², c = 4πζ/d", () => {
    const s = Spring.fromDuration(0.5, 0);
    expect(s.stiffness).toBeCloseTo((2 * Math.PI / 0.5) ** 2, 9);
    expect(s.damping).toBeCloseTo((4 * Math.PI) / 0.5, 9);
    expect(s.dampingRatio).toBeCloseTo(1, 12);
  });

  it("round-trips duration and bounce, including negative bounce", () => {
    for (const b of [-0.6, -0.2, 0, 0.15, 0.3, 0.7]) {
      const s = Spring.fromDuration(0.42, b);
      expect(s.duration).toBeCloseTo(0.42, 10);
      expect(s.bounce).toBeCloseTo(b, 10);
    }
  });

  it("duration does not depend on bounce", () => {
    expect(Spring.fromDuration(0.5, 0.6).stiffness).toBeCloseTo(Spring.fromDuration(0.5, -0.6).stiffness, 10);
  });

  it("CASpringAnimation defaults: m 1, k 100, c 10 → ζ 0.5", () => {
    expect(SPRINGS.coreAnimation.dampingRatio).toBeCloseTo(0.5, 12);
    expect(SPRINGS.coreAnimation.naturalFrequency).toBeCloseTo(10, 12);
  });

  it("settlingDuration round-trips through fromSettlingDuration", () => {
    const s = Spring.fromSettlingDuration(0.8, 0.7);
    expect(s.settlingDuration()).toBeCloseTo(0.8, 2);
  });

  it("normalises gesture velocity like UIKit initialSpringVelocity", () => {
    expect(normalizedVelocity(500, 100, 300)).toBe(2.5);
    expect(normalizedVelocity(500, 100, 100)).toBe(0);
  });
});

describe("closed-form solution", () => {
  for (const [name, s] of Object.entries(REGIMES)) {
    describe(name, () => {
      it("starts at x₀ with velocity v₀", () => {
        const r = s.solve(0, -3, 7);
        expect(r.x).toBeCloseTo(-3, 12);
        expect(r.v).toBeCloseTo(7, 12);
      });

      it("v is dx/dt and satisfies m·x'' + c·x' + k·x = 0", () => {
        const h = 1e-5;
        for (const t of [0.01, 0.1, 0.27, 0.6]) {
          const a = s.solve(t - h, -1, 2);
          const b = s.solve(t + h, -1, 2);
          const mid = s.solve(t, -1, 2);
          expect((b.x - a.x) / (2 * h)).toBeCloseTo(mid.v, 4);
          const accel = (b.v - a.v) / (2 * h);
          expect(s.mass * accel + s.damping * mid.v + s.stiffness * mid.x).toBeCloseTo(0, 2);
        }
      });

      it("energy never increases (dE/dt = −c·v²)", () => {
        let prev = Infinity;
        for (let t = 0; t < 2; t += 0.005) {
          const { x, v } = s.solve(t, -1, 3);
          const e = s.energy(x, v);
          expect(e).toBeLessThanOrEqual(prev + 1e-9);
          prev = e;
        }
      });

      it("stays settled after settlingDuration", () => {
        const T = s.settlingDuration(0.001);
        for (let t = T; t < T + 3; t += 0.002) expect(Math.abs(s.progress(t) - 1)).toBeLessThan(0.001);
      });

      it("envelope bounds the solution", () => {
        for (let t = 0; t < 2; t += 0.01) {
          const r = s.solve(t, -1, 4);
          const e = s.envelope(t, -1, 4);
          expect(Math.abs(r.x)).toBeLessThanOrEqual(e.x + 1e-12);
          expect(Math.abs(r.v)).toBeLessThanOrEqual(e.v + 1e-9);
        }
      });
    });
  }

  it("overshoot and peak time match e^(−πζ/√(1−ζ²)) and π/ω_d", () => {
    const s = SPRINGS.bouncy;
    let max = 0;
    let at = 0;
    for (let t = 0; t < 2; t += 1e-4) {
      const p = s.progress(t);
      if (p > max) { max = p; at = t; }
    }
    expect(max - 1).toBeCloseTo(s.overshoot, 5);
    expect(at).toBeCloseTo(s.peakTime, 3);
  });

  it("critically and overdamped springs never overshoot from rest", () => {
    for (const s of [REGIMES.critical, REGIMES.overdamped]) {
      expect(s.overshoot).toBe(0);
      for (let t = 0; t < 3; t += 0.001) expect(s.progress(t)).toBeLessThanOrEqual(1 + 1e-12);
    }
  });
});

describe("SpringAnimator", () => {
  it("is frame-rate independent", () => {
    const at = (hz: number) => {
      const a = new SpringAnimator(0, { spring: SPRINGS.bouncy, precision: 1e-12 });
      a.target = 100;
      for (let i = 0; i < hz / 2; i++) a.step(1 / hz);
      return a.value;
    };
    const exact = SPRINGS.bouncy.value(0, 100, 0.5).value;
    expect(at(60)).toBeCloseTo(exact, 8);
    expect(at(120)).toBeCloseTo(exact, 8);
  });

  it("keeps velocity when retargeted mid-flight", () => {
    const a = new SpringAnimator(0, { spring: SPRINGS.snappy });
    a.target = 100;
    a.step(0.1);
    const v = a.velocity;
    a.target = -50;
    expect(a.velocity).toBe(v);
    a.step(1e-6);
    expect(a.velocity).toBeCloseTo(v, 1);
  });
});

describe("timing curves", () => {
  it("hit endpoints and respect symmetry", () => {
    for (const c of Object.values(TIMING)) {
      expect(c.at(0)).toBe(0);
      expect(c.at(1)).toBe(1);
    }
    expect(TIMING.easeInEaseOut.at(0.5)).toBeCloseTo(0.5, 6);
    expect(TIMING.easeIn.at(0.3) + TIMING.easeOut.at(0.7)).toBeCloseTo(1, 6);
    expect(TIMING.linear.at(0.37)).toBeCloseTo(0.37, 6);
  });

  it("matches a brute-force parametric solve", () => {
    const pts = [0.25, 0.1, 0.25, 1] as const;
    const c = new CubicBezier(pts);
    for (let s = 0.05; s < 1; s += 0.05) {
      const B = (p1: number, p2: number) => 3 * (1 - s) ** 2 * s * p1 + 3 * (1 - s) * s * s * p2 + s ** 3;
      expect(c.at(B(pts[0], pts[2]))).toBeCloseTo(B(pts[1], pts[3]), 6);
    }
  });
});

describe("gesture physics", () => {
  it("rubber band: f(0)=0, f'(0)=c, bounded by the dimension", () => {
    expect(rubberBand(0, 400)).toBe(0);
    expect(rubberBand(1e-6, 400) / 1e-6).toBeCloseTo(0.55, 5);
    expect(rubberBand(1e9, 400)).toBeLessThan(400);
    expect(rubberBand(-50, 400)).toBeCloseTo(-rubberBand(50, 400), 12);
    expect(rubberBandClamp(150, 0, 100, 400)).toBeCloseTo(100 + rubberBand(50, 400), 12);
    expect(rubberBandClamp(40, 0, 100, 400)).toBe(40);
  });

  it("decay converges to the projection distance", () => {
    for (const r of [DecelerationRate.normal, DecelerationRate.fast]) {
      const exact = decay(0, 2000, 60, r).value;
      expect(exact).toBeCloseTo(-2000 / (1000 * Math.log(r)), 6);
      // Apple's per-millisecond sum vs the continuous integral: within 1% for both rates.
      expect(Math.abs(project(2000, r) / exact - 1)).toBeLessThan(0.01);
    }
  });

  it("decayDuration is when speed reaches the threshold", () => {
    const t = decayDuration(1500);
    expect(decay(0, 1500, t).velocity).toBeCloseTo(0.5, 9);
  });

  it("a flick picks the target momentum carries it to", () => {
    expect(nearestTarget(10, 0, [0, 200, 400])).toBe(0);
    expect(nearestTarget(10, 900, [0, 200, 400])).toBe(400);
  });

  it("velocity tracker recovers a constant speed", () => {
    const vt = new VelocityTracker();
    for (let t = 0; t <= 200; t += 8) vt.add(3 * t, t);
    expect(vt.velocity()).toBeCloseTo(3000, 6);
  });
});

describe("springToCss", () => {
  it("emits a linear() easing within tolerance of the true curve", () => {
    const s = SPRINGS.bouncy;
    const { easing, durationMs } = springToCss(s);
    expect(easing.startsWith("linear(0, ")).toBe(true);
    expect(easing.endsWith(", 1)")).toBe(true);
    const stops = easing.slice(7, -1).split(", ").slice(1, -1).map((p) => p.split(" ").map(parseFloat));
    const xs = [0, ...stops.map((p) => p[1] / 100), 1];
    const ys = [0, ...stops.map((p) => p[0]), 1];
    for (let f = 0; f <= 1; f += 0.003) {
      const i = Math.max(1, xs.findIndex((x) => x >= f));
      const y = ys[i - 1] + ((ys[i] - ys[i - 1]) * (f - xs[i - 1])) / (xs[i] - xs[i - 1] || 1);
      expect(Math.abs(y - s.progress((f * durationMs) / 1000))).toBeLessThan(0.004);
    }
  });
});
