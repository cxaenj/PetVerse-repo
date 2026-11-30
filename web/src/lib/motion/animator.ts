import { Spring, SPRINGS } from "./spring";

export type AnimatorOptions = {
  spring?: Spring;
  /** Rest threshold in value units (both displacement and speed/ω₀). */
  precision?: number;
  onUpdate?: (value: number, velocity: number) => void;
  onRest?: (value: number) => void;
};

/**
 * Interruptible, velocity-preserving spring, the behaviour of SwiftUI animations and
 * UIViewPropertyAnimator: retargeting mid-flight starts a new spring from the
 * current position *and velocity*, so motion never jumps or stops dead.
 *
 * Each frame applies the exact solution over the elapsed dt, so the result does not
 * depend on frame rate.
 */
export class SpringAnimator {
  value: number;
  velocity = 0;
  target: number;
  spring: Spring;
  private precision: number;
  private raf = 0;
  private last = 0;
  private opts: AnimatorOptions;

  constructor(initial: number, opts: AnimatorOptions = {}) {
    this.value = initial;
    this.target = initial;
    this.spring = opts.spring ?? SPRINGS.smooth;
    this.precision = opts.precision ?? 0.01;
    this.opts = opts;
  }

  get isAnimating() {
    return this.raf !== 0;
  }

  /** Animate to `target`, keeping the current velocity (optionally overriding it). */
  to(target: number, { spring, velocity }: { spring?: Spring; velocity?: number } = {}) {
    this.target = target;
    if (spring) this.spring = spring;
    if (velocity !== undefined) this.velocity = velocity;
    if (prefersReducedMotion()) return this.jump(target);
    if (!this.raf) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.tick);
    }
  }

  /** Set the value immediately (finger tracking) and stop any running animation. */
  jump(value: number, velocity = 0) {
    this.stop();
    this.value = value;
    this.target = value;
    this.velocity = velocity;
    this.opts.onUpdate?.(value, velocity);
  }

  /** Advance by dt seconds using the closed-form solution. Returns true when at rest. */
  step(dt: number): boolean {
    const { x, v } = this.spring.solve(dt, this.value - this.target, this.velocity);
    this.value = this.target + x;
    this.velocity = v;
    const rest = Math.abs(x) < this.precision && Math.abs(v) < this.precision * this.spring.naturalFrequency;
    if (rest) {
      this.value = this.target;
      this.velocity = 0;
    }
    return rest;
  }

  stop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private tick = (now: number) => {
    const dt = Math.max(0, (now - this.last) / 1000);
    this.last = now;
    const rest = this.step(dt);
    this.opts.onUpdate?.(this.value, this.velocity);
    if (rest) {
      this.raf = 0;
      this.opts.onRest?.(this.value);
    } else {
      this.raf = requestAnimationFrame(this.tick);
    }
  };
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}
