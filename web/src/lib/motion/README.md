# Motion: Apple's animation math

How iOS and macOS animate, rebuilt from the published model (SwiftUI `Spring`,
`CASpringAnimation`, `CAMediaTimingFunction`, `UIScrollView`, WWDC18 "Designing
Fluid Interfaces", WWDC23 "Animate with springs"). Every formula below is covered
by `tests/motion/motion.test.ts`.

| File | What it models |
| --- | --- |
| `spring.ts` | Damped spring: parameters, exact solution, settling, overshoot, presets |
| `bezier.ts` | Cubic Bézier timing curves and Apple's named curves |
| `gestures.ts` | Rubber banding, momentum decay, flick projection, velocity tracking |
| `animator.ts` | Interruptible spring that keeps its velocity when retargeted |
| `css.ts`, `tokens.ts` | Springs compiled to CSS `linear()` (`src/styles/motion.css`) |

## 1. The spring

    m·x'' + c·x' + k·x = 0        x = displacement from the target

    ω₀ = √(k/m)                   natural frequency
    ζ  = c / (2√(km))             damping ratio (SwiftUI "dampingFraction")

**Apple's parameters** (mass 1):

    duration d = 2π/ω₀            → k = (2π/d)²
    ζ = 1 − bounce                 (bounce ≥ 0)
    ζ = 1 / (1 + bounce)           (bounce < 0)
    c = 4πζ / d

*Duration is independent of bounce*: stiffness depends only on d, so adding bounce
never makes an animation feel longer. `response` (the older API) is the same number.

**Exact solution** (x₀ start displacement, v₀ start velocity):

| Regime | x(t) |
| --- | --- |
| ζ < 1, underdamped | e^(−ζω₀t)·[x₀ cos ω_d t + ((v₀ + ζω₀x₀)/ω_d) sin ω_d t], with ω_d = ω₀√(1−ζ²) |
| ζ = 1, critical | e^(−ω₀t)·[x₀ + (v₀ + ω₀x₀)t] |
| ζ > 1, overdamped | C₁e^(r₁t) + C₂e^(r₂t), with r₁,₂ = −ω₀(ζ ∓ √(ζ²−1)), C₁ = (v₀ − r₂x₀)/(r₁ − r₂), C₂ = x₀ − C₁ |

**Results that follow:**

- *Energy*: E = ½kx² + ½mv² and dE/dt = −c·v² ≤ 0, so a spring never gains energy.
- *No overshoot when ζ ≥ 1*: starting from rest, critical and overdamped springs approach the target from one side only.
- *Peak overshoot* (from rest) = e^(−πζ/√(1−ζ²)), reached at t_p = π/ω_d.
- *Logarithmic decrement* between successive peaks: δ = 2πζ/√(1−ζ²).
- *Settling duration*: the last time |x| ≥ ε or |v| ≥ ε·ω₀ for a unit move. The default ε is 0.001, the same as SwiftUI's default. Exponential envelopes prove the spring stays settled after that time.
- *Frame-rate independence*: stepping the exact solution by any dt reproduces the same curve.

**Presets** (iOS 17 / macOS 14):

| Preset | Parameters |
| --- | --- |
| `.smooth` | duration 0.5, bounce 0 |
| `.snappy` | duration 0.5, bounce 0.15 |
| `.bouncy` | duration 0.5, bounce 0.3 |
| `.interactiveSpring` | response 0.15, ζ 0.86 |
| Pre-iOS 17 `.spring()` | response 0.55, ζ 0.825 |
| `CASpringAnimation` defaults | m 1, k 100, c 10 |

**Velocity units**: UIKit's `initialSpringVelocity` and `CASpringAnimation.initialVelocity`
are measured in *distance fractions per second*: v = gesture velocity / distance
(`normalizedVelocity`).

## 2. Timing curves (`CAMediaTimingFunction`)

    B(s) = 3(1−s)²s·P₁ + 3(1−s)s²·P₂ + s³

To find the progress at elapsed fraction t, solve x(s) = t (Newton's method, with
bisection as a fallback), then return y(s).

| Name | Control points |
| --- | --- |
| default | (0.25, 0.1, 0.25, 1) |
| easeIn | (0.42, 0, 1, 1) |
| easeOut | (0, 0, 0.58, 1) |
| easeInEaseOut | (0.42, 0, 0.58, 1) |
| linear | (0, 0, 1, 1) |

## 3. Gestures

**Rubber band**: f(x, d) = (1 − 1/(x·c/d + 1))·d, with c = 0.55. It gives f'(0) = c, and
f stays below d, so you can never drag content more than one view-size past its edge.

**Deceleration rate** r is the factor applied to velocity per millisecond
(normal 0.998, fast 0.99):

    v(t) = v₀·r^(1000t)
    x(t) = x₀ + v₀·(r^(1000t) − 1)/(1000 ln r)
    total distance = −v₀/(1000 ln r)
    Apple's approximation: project(v₀) = (v₀/1000)·r/(1 − r)

The approximation is within 1% of the exact value at both rates.

**Flick to a target**: project the release velocity, choose the nearest target, then
start a spring with that same velocity so the hand-off has no visible seam.

**Interruption**: retargeting keeps the current position and velocity (`SpringAnimator.to`).

## Using it

```css
transition: transform var(--spring-snappy-duration) var(--spring-snappy);
```

```ts
const a = new SpringAnimator(0, { spring: snappy(), onUpdate: (v) => (el.style.transform = `translateX(${v}px)`) });
a.to(240, { velocity: releaseVelocity });
```

When you change a preset, run `npm run motion:css`. A test fails if `motion.css` is out of date.
Reduced motion: `SpringAnimator` jumps straight to the target, and CSS transitions are
already disabled in `tokens.css`.
