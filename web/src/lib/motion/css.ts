import { Spring } from "./spring";

/**
 * Compile a spring into a CSS `linear()` easing plus a duration, so plain CSS
 * transitions move exactly like the SwiftUI spring (sampled from the closed form,
 * then reduced with Ramer–Douglas–Peucker so the string stays short).
 */
export function springToCss(spring: Spring, { epsilon = 0.001, tolerance = 0.0015, initialVelocity = 0 } = {}) {
  const duration = spring.settlingDuration(epsilon, initialVelocity);
  const n = Math.max(40, Math.ceil(duration * 120));
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    pts.push([f, spring.progress(f * duration, initialVelocity)]);
  }
  pts[n][1] = 1;
  const kept = rdp(pts, tolerance);
  const stops = kept.map(([f, y], i) =>
    i === 0 || i === kept.length - 1 ? fmt(y, 4) : `${fmt(y, 4)} ${fmt(f * 100, 2)}%`,
  );
  return { easing: `linear(${stops.join(", ")})`, durationMs: Math.round(duration * 1000) };
}

function fmt(n: number, digits: number) {
  return String(Number(n.toFixed(digits)));
}

function rdp(pts: [number, number][], tol: number): [number, number][] {
  if (pts.length < 3) return pts;
  const [x1, y1] = pts[0];
  const [x2, y2] = pts[pts.length - 1];
  let maxD = 0;
  let idx = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i];
    // Vertical distance: what matters is the progress error at a given time.
    const yLine = y1 + ((y2 - y1) * (x - x1)) / (x2 - x1);
    const d = Math.abs(y - yLine);
    if (d > maxD) {
      maxD = d;
      idx = i;
    }
  }
  if (maxD <= tol) return [pts[0], pts[pts.length - 1]];
  const left = rdp(pts.slice(0, idx + 1), tol);
  const right = rdp(pts.slice(idx), tol);
  return [...left.slice(0, -1), ...right];
}
