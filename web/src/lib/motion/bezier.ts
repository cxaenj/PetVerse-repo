/**
 * Cubic Bézier timing curves: `CAMediaTimingFunction`, `UIView.AnimationCurve`,
 * SwiftUI `.easeIn/.easeOut/.easeInOut/.timingCurve`.
 *
 * The curve runs from P₀ = (0,0) to P₃ = (1,1) with control points P₁, P₂:
 *
 *   B(s) = 3(1−s)²s·P₁ + 3(1−s)s²·P₂ + s³        s ∈ [0, 1]
 *
 * Expanded per axis as a polynomial (Horner form, as in WebKit's UnitBezier):
 *   c = 3p₁,  b = 3(p₂ − p₁) − c,  a = 1 − c − b,   B(s) = ((a·s + b)·s + c)·s
 *
 * For an elapsed fraction t we solve x(s) = t for s (Newton–Raphson, falling back
 * to bisection, which always converges because x(s) is monotonic for p₁x, p₂x ∈ [0,1]),
 * then return y(s).
 */

export type BezierPoints = readonly [number, number, number, number];

export class CubicBezier {
  private readonly ax: number;
  private readonly bx: number;
  private readonly cx: number;
  private readonly ay: number;
  private readonly by: number;
  private readonly cy: number;

  constructor(readonly points: BezierPoints) {
    const [x1, y1, x2, y2] = points;
    if (x1 < 0 || x1 > 1 || x2 < 0 || x2 > 1) throw new RangeError("Bézier x control points must be in [0, 1]");
    this.cx = 3 * x1;
    this.bx = 3 * (x2 - x1) - this.cx;
    this.ax = 1 - this.cx - this.bx;
    this.cy = 3 * y1;
    this.by = 3 * (y2 - y1) - this.cy;
    this.ay = 1 - this.cy - this.by;
  }

  private sampleX(s: number) {
    return ((this.ax * s + this.bx) * s + this.cx) * s;
  }
  private sampleY(s: number) {
    return ((this.ay * s + this.by) * s + this.cy) * s;
  }
  private slopeX(s: number) {
    return (3 * this.ax * s + 2 * this.bx) * s + this.cx;
  }
  private slopeY(s: number) {
    return (3 * this.ay * s + 2 * this.by) * s + this.cy;
  }

  /** Solve x(s) = x for the curve parameter s. */
  solveCurveX(x: number, epsilon = 1e-7): number {
    let s = x;
    for (let i = 0; i < 8; i++) {
      const err = this.sampleX(s) - x;
      if (Math.abs(err) < epsilon) return s;
      const d = this.slopeX(s);
      if (Math.abs(d) < 1e-6) break;
      s -= err / d;
    }
    let lo = 0;
    let hi = 1;
    s = x;
    if (s <= lo) return lo;
    if (s >= hi) return hi;
    while (lo < hi) {
      const v = this.sampleX(s);
      if (Math.abs(v - x) < epsilon) return s;
      if (x > v) lo = s;
      else hi = s;
      s = (lo + hi) / 2;
      if (hi - lo < epsilon) break;
    }
    return s;
  }

  /** Progress (y) at elapsed fraction t (x). */
  at(t: number): number {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return this.sampleY(this.solveCurveX(t));
  }

  /** dy/dx at t: the speed of the animation relative to linear. */
  slope(t: number): number {
    const s = this.solveCurveX(Math.min(1, Math.max(0, t)));
    const dx = this.slopeX(s);
    return dx === 0 ? 0 : this.slopeY(s) / dx;
  }

  toCss(): string {
    return `cubic-bezier(${this.points.join(", ")})`;
  }
}

/** Control points documented for `CAMediaTimingFunctionName`. */
export const TIMING = {
  linear: new CubicBezier([0, 0, 1, 1]),
  easeIn: new CubicBezier([0.42, 0, 1, 1]),
  easeOut: new CubicBezier([0, 0, 0.58, 1]),
  easeInEaseOut: new CubicBezier([0.42, 0, 0.58, 1]),
  /** `CAMediaTimingFunctionName.default`, used by implicit layer animations. */
  default: new CubicBezier([0.25, 0.1, 0.25, 1]),
} as const;
