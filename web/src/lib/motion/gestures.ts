/**
 * Gesture physics from UIScrollView and WWDC18 "Designing Fluid Interfaces".
 *
 * Rubber banding (resistance past the content edge):
 *   f(x, d, c) = (1 − 1/(x·c/d + 1)) · d          c = 0.55 (UIScrollView), d = view size
 *   f(0) = 0,  f'(0) = c,  f(x) → d as x → ∞  (you can never drag past one screen).
 *
 * Deceleration (momentum scrolling). UIScrollView.DecelerationRate is the factor the
 * velocity is multiplied by every millisecond: normal 0.998, fast 0.99.
 *   v(t) = v₀ · r^(1000t)
 *   x(t) = x₀ + v₀ · (r^(1000t) − 1) / (1000·ln r)
 *   total distance (t → ∞) = −v₀ / (1000·ln r)
 * Apple's discrete approximation (WWDC18 `project`):  (v₀/1000) · r / (1 − r)
 *
 * Projection lets a flick choose its destination: project where momentum would
 * carry the content, snap to the nearest target, and hand the release velocity to a
 * spring so the motion stays continuous.
 */

export const RUBBER_BAND_COEFFICIENT = 0.55;

export const DecelerationRate = { normal: 0.998, fast: 0.99 } as const;

/** Rubber-band an overscroll distance (sign preserved). */
export function rubberBand(offset: number, dimension: number, c = RUBBER_BAND_COEFFICIENT): number {
  if (dimension <= 0) return 0;
  const sign = Math.sign(offset);
  const x = Math.abs(offset);
  return sign * (1 - 1 / ((x * c) / dimension + 1)) * dimension;
}

/** Clamp to [min, max] with rubber-band resistance outside the range. */
export function rubberBandClamp(x: number, min: number, max: number, dimension: number, c = RUBBER_BAND_COEFFICIENT): number {
  if (x < min) return min - rubberBand(min - x, dimension, c);
  if (x > max) return max + rubberBand(x - max, dimension, c);
  return x;
}

/** WWDC18 `project(initialVelocity:decelerationRate:)`, velocity in points/s. */
export function project(velocity: number, rate: number = DecelerationRate.normal): number {
  return ((velocity / 1000) * rate) / (1 - rate);
}

/** Exact continuous-time decay: position and velocity at t seconds. */
export function decay(x0: number, v0: number, t: number, rate: number = DecelerationRate.normal) {
  const k = 1000 * Math.log(rate);
  const f = Math.exp(k * t);
  return { value: x0 + (v0 * (f - 1)) / k, velocity: v0 * f };
}

/** Time for decay to slow below `threshold` points/s (UIKit stops near 0.5 pt/s). */
export function decayDuration(v0: number, rate: number = DecelerationRate.normal, threshold = 0.5): number {
  if (Math.abs(v0) <= threshold) return 0;
  return Math.log(threshold / Math.abs(v0)) / (1000 * Math.log(rate));
}

/** Pick the target nearest to where momentum would carry `position`. */
export function nearestTarget(position: number, velocity: number, targets: readonly number[], rate: number = DecelerationRate.normal): number {
  if (targets.length === 0) throw new RangeError("targets is empty");
  const projected = position + project(velocity, rate);
  let best = targets[0];
  for (const t of targets) if (Math.abs(t - projected) < Math.abs(best - projected)) best = t;
  return best;
}

/**
 * Release velocity from recent pointer samples: least-squares slope over the last
 * `windowMs` (UIPanGestureRecognizer reports a smoothed velocity in the same way).
 */
export class VelocityTracker {
  private samples: { t: number; x: number }[] = [];
  constructor(private readonly windowMs = 100) {}

  reset() {
    this.samples = [];
  }

  add(x: number, timeMs: number) {
    this.samples.push({ t: timeMs, x });
    const cutoff = timeMs - this.windowMs;
    while (this.samples.length > 2 && this.samples[0].t < cutoff) this.samples.shift();
  }

  /** Units per second. */
  velocity(): number {
    const n = this.samples.length;
    if (n < 2) return 0;
    let st = 0, sx = 0, stt = 0, stx = 0;
    for (const { t, x } of this.samples) {
      st += t; sx += x; stt += t * t; stx += t * x;
    }
    const den = n * stt - st * st;
    return den === 0 ? 0 : ((n * stx - st * sx) / den) * 1000;
  }
}
