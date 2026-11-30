/**
 * Damped harmonic oscillator, the model behind SwiftUI `Spring`, `CASpringAnimation`
 * and `UIView.animate(usingSpringWithDamping:)`.
 *
 *   m·x'' + c·x' + k·x = 0          x = displacement from the target
 *
 *   ω₀ = √(k/m)                      undamped angular frequency
 *   ζ  = c / (2√(k·m))               damping ratio ("dampingFraction")
 *
 * Apple's designer-facing parameters (WWDC23 "Animate with springs"), mass m = 1:
 *
 *   duration (= response, perceptual duration) d = 2π / ω₀   →  k = (2π/d)²·m
 *   bounce b ∈ (-1, 1):   ζ = 1 − b         (b ≥ 0)
 *                         ζ = 1 / (1 + b)   (b < 0, overdamped)
 *   damping               c = 4π·ζ·m / d
 *
 * Duration depends only on stiffness/mass, so changing bounce never changes how
 * "long" a spring feels: that is the point of Apple's parameterisation.
 *
 * Closed-form solutions (x₀ = initial displacement, v₀ = initial velocity):
 *
 *   ζ < 1  (underdamped)  ω_d = ω₀√(1−ζ²)
 *          x(t) = e^(−ζω₀t) · [ x₀·cos(ω_d t) + ((v₀ + ζω₀x₀)/ω_d)·sin(ω_d t) ]
 *   ζ = 1  (critical)
 *          x(t) = e^(−ω₀t) · [ x₀ + (v₀ + ω₀x₀)·t ]
 *   ζ > 1  (overdamped)   r₁,₂ = −ω₀(ζ ∓ √(ζ²−1))
 *          x(t) = C₁e^(r₁t) + C₂e^(r₂t),  C₁ = (v₀ − r₂x₀)/(r₁ − r₂),  C₂ = x₀ − C₁
 *
 * Because the solution is exact, stepping by any dt gives the same curve at any
 * frame rate (60, 120 Hz ProMotion, or a dropped frame).
 */

export type SpringParams = { mass: number; stiffness: number; damping: number };

export type SpringState = { value: number; velocity: number };

export class Spring implements SpringParams {
  readonly mass: number;
  readonly stiffness: number;
  readonly damping: number;

  constructor({ mass, stiffness, damping }: SpringParams) {
    if (!(mass > 0) || !(stiffness > 0) || !(damping >= 0)) {
      throw new RangeError("Spring needs mass > 0, stiffness > 0, damping >= 0");
    }
    this.mass = mass;
    this.stiffness = stiffness;
    this.damping = damping;
  }

  /** SwiftUI `Spring(duration:bounce:)` and `CASpringAnimation(perceptualDuration:bounce:)`. */
  static fromDuration(duration = 0.5, bounce = 0, mass = 1): Spring {
    if (!(duration > 0)) throw new RangeError("duration must be > 0");
    if (!(bounce > -1 && bounce < 1)) throw new RangeError("bounce must be in (-1, 1)");
    const zeta = bounce >= 0 ? 1 - bounce : 1 / (1 + bounce);
    return Spring.fromResponse(duration, zeta, mass);
  }

  /** SwiftUI `Spring(response:dampingRatio:)` / `.spring(response:dampingFraction:)`. */
  static fromResponse(response: number, dampingRatio: number, mass = 1): Spring {
    if (!(response > 0)) throw new RangeError("response must be > 0");
    const omega = (2 * Math.PI) / response;
    return new Spring({ mass, stiffness: omega * omega * mass, damping: 2 * dampingRatio * omega * mass });
  }

  /** `CASpringAnimation` physical parameters. Core Animation defaults: m 1, k 100, c 10. */
  static fromPhysics(mass = 1, stiffness = 100, damping = 10): Spring {
    return new Spring({ mass, stiffness, damping });
  }

  /**
   * SwiftUI `Spring(settlingDuration:dampingRatio:epsilon:)`. Solved numerically:
   * settling time is monotonic in response for a fixed ζ, so bisection converges.
   */
  static fromSettlingDuration(settlingDuration: number, dampingRatio = 1, epsilon = 0.001): Spring {
    let lo = 1e-4;
    let hi = settlingDuration * 4;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (Spring.fromResponse(mid, dampingRatio).settlingDuration(epsilon) > settlingDuration) hi = mid;
      else lo = mid;
    }
    return Spring.fromResponse((lo + hi) / 2, dampingRatio);
  }

  /** ω₀ = √(k/m), rad/s. */
  get naturalFrequency(): number {
    return Math.sqrt(this.stiffness / this.mass);
  }

  /** ζ = c / 2√(km). */
  get dampingRatio(): number {
    return this.damping / (2 * Math.sqrt(this.stiffness * this.mass));
  }

  /** Perceptual duration / response: 2π/ω₀ (one undamped period). */
  get duration(): number {
    return (2 * Math.PI) / this.naturalFrequency;
  }

  /** Inverse of the bounce mapping: b = 1 − ζ (ζ ≤ 1), b = 1/ζ − 1 (ζ > 1). */
  get bounce(): number {
    const z = this.dampingRatio;
    return z <= 1 ? 1 - z : 1 / z - 1;
  }

  /** ω_d = ω₀√(1−ζ²); 0 unless underdamped. */
  get dampedFrequency(): number {
    const z = this.dampingRatio;
    return z < 1 ? this.naturalFrequency * Math.sqrt(1 - z * z) : 0;
  }

  /**
   * Displacement and velocity at time t, starting from displacement x0 and velocity v0.
   * Everything is relative to the target (target = 0).
   */
  solve(t: number, x0: number, v0 = 0): { x: number; v: number } {
    const w0 = this.naturalFrequency;
    const z = this.dampingRatio;
    if (Math.abs(z - 1) < 1e-9) {
      const a = x0;
      const b = v0 + w0 * x0;
      const e = Math.exp(-w0 * t);
      return { x: e * (a + b * t), v: e * (b - w0 * (a + b * t)) };
    }
    if (z < 1) {
      const a = z * w0;
      const wd = w0 * Math.sqrt(1 - z * z);
      const A = x0;
      const B = (v0 + a * x0) / wd;
      const e = Math.exp(-a * t);
      const c = Math.cos(wd * t);
      const s = Math.sin(wd * t);
      return {
        x: e * (A * c + B * s),
        v: e * ((B * wd - a * A) * c - (a * B + A * wd) * s),
      };
    }
    const root = Math.sqrt(z * z - 1);
    const r1 = -w0 * (z - root);
    const r2 = -w0 * (z + root);
    const c1 = (v0 - r2 * x0) / (r1 - r2);
    const c2 = x0 - c1;
    const e1 = Math.exp(r1 * t);
    const e2 = Math.exp(r2 * t);
    return { x: c1 * e1 + c2 * e2, v: r1 * c1 * e1 + r2 * c2 * e2 };
  }

  /** Animate from → to with initial velocity (value units/s). SwiftUI `Spring.value(...)`. */
  value(from: number, to: number, t: number, velocity = 0): SpringState {
    const { x, v } = this.solve(t, from - to, velocity);
    return { value: to + x, velocity: v };
  }

  /**
   * Normalised progress 0 → 1. `initialVelocity` is in "fractions of the distance per
   * second", the unit of UIKit `initialSpringVelocity` and CASpringAnimation `initialVelocity`.
   */
  progress(t: number, initialVelocity = 0): number {
    return 1 + this.solve(t, -1, initialVelocity).x;
  }

  /**
   * Upper bounds for |x(t)| and |v(t)| (exponential envelopes). Used to prove that
   * a spring has settled for good rather than passing through zero mid-oscillation.
   */
  envelope(t: number, x0: number, v0: number): { x: number; v: number } {
    const w0 = this.naturalFrequency;
    const z = this.dampingRatio;
    if (Math.abs(z - 1) < 1e-9) {
      const a = Math.abs(x0);
      const b = Math.abs(v0 + w0 * x0);
      const e = Math.exp(-w0 * t);
      return { x: e * (a + b * t), v: e * (b + w0 * (a + b * t)) };
    }
    if (z < 1) {
      const a = z * w0;
      const wd = w0 * Math.sqrt(1 - z * z);
      const A = x0;
      const B = (v0 + a * x0) / wd;
      const e = Math.exp(-a * t);
      return { x: e * Math.hypot(A, B), v: e * Math.hypot(B * wd - a * A, a * B + A * wd) };
    }
    const root = Math.sqrt(z * z - 1);
    const r1 = -w0 * (z - root);
    const r2 = -w0 * (z + root);
    const c1 = (v0 - r2 * x0) / (r1 - r2);
    const c2 = x0 - c1;
    const e1 = Math.exp(r1 * t);
    const e2 = Math.exp(r2 * t);
    return { x: Math.abs(c1) * e1 + Math.abs(c2) * e2, v: Math.abs(r1 * c1) * e1 + Math.abs(r2 * c2) * e2 };
  }

  /**
   * Time after which the normalised animation (0 → 1, distance 1) stays within ε of
   * the target with speed under ε·ω₀. Equivalent to `Spring.settlingDuration` /
   * `CASpringAnimation.settlingDuration`; SwiftUI's default ε is 0.001.
   */
  settlingDuration(epsilon = 0.001, initialVelocity = 0): number {
    const x0 = -1;
    const vEps = epsilon * this.naturalFrequency;
    const dt = 1 / 1000;
    let lastUnsettled = 0;
    for (let t = 0; t < 120; t += dt) {
      const { x, v } = this.solve(t, x0, initialVelocity);
      if (Math.abs(x) >= epsilon || Math.abs(v) >= vEps) lastUnsettled = t;
      const env = this.envelope(t, x0, initialVelocity);
      if (env.x < epsilon && env.v < vEps) break;
    }
    return lastUnsettled + dt;
  }

  /**
   * Maximum overshoot past the target as a fraction of the distance, for a spring
   * starting at rest:  M_p = e^(−πζ/√(1−ζ²))  (0 when ζ ≥ 1).
   */
  get overshoot(): number {
    const z = this.dampingRatio;
    return z < 1 ? Math.exp((-Math.PI * z) / Math.sqrt(1 - z * z)) : 0;
  }

  /** Time of the first (largest) overshoot peak, t_p = π/ω_d. Infinity when ζ ≥ 1. */
  get peakTime(): number {
    const wd = this.dampedFrequency;
    return wd > 0 ? Math.PI / wd : Infinity;
  }

  /** Logarithmic decrement between successive peaks: δ = 2πζ/√(1−ζ²). */
  get logDecrement(): number {
    const z = this.dampingRatio;
    return z < 1 ? (2 * Math.PI * z) / Math.sqrt(1 - z * z) : Infinity;
  }

  /** Total mechanical energy E = ½kx² + ½mv² (always non-increasing: dE/dt = −c·v²). */
  energy(x: number, v: number): number {
    return 0.5 * this.stiffness * x * x + 0.5 * this.mass * v * v;
  }
}

/**
 * Convert a gesture velocity in points/s into UIKit's normalised
 * `initialSpringVelocity` (fractions of the remaining distance per second).
 */
export function normalizedVelocity(pointsPerSecond: number, from: number, to: number): number {
  const distance = to - from;
  return distance === 0 ? 0 : pointsPerSecond / distance;
}

// SwiftUI presets (iOS 17 / macOS 14). `extraBounce` adds to the preset's bounce.
export const smooth = (duration = 0.5, extraBounce = 0) => Spring.fromDuration(duration, 0 + extraBounce);
export const snappy = (duration = 0.5, extraBounce = 0) => Spring.fromDuration(duration, 0.15 + extraBounce);
export const bouncy = (duration = 0.5, extraBounce = 0) => Spring.fromDuration(duration, 0.3 + extraBounce);
/** `.interactiveSpring`: response 0.15, dampingFraction 0.86 (used while tracking a finger). */
export const interactiveSpring = () => Spring.fromResponse(0.15, 0.86);
/** Pre-iOS 17 `.spring()`: response 0.55, dampingFraction 0.825. */
export const legacySpring = () => Spring.fromResponse(0.55, 0.825);

export const SPRINGS = {
  smooth: smooth(),
  snappy: snappy(),
  bouncy: bouncy(),
  interactive: interactiveSpring(),
  legacy: legacySpring(),
  /** CASpringAnimation with all defaults (mass 1, stiffness 100, damping 10). */
  coreAnimation: Spring.fromPhysics(),
} as const;
