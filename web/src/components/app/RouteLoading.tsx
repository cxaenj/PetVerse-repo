/**
 * Route skeleton for the staff app. Every section has its own `loading.tsx` that
 * renders this, so each nav click lands on a fresh Suspense boundary and commits
 * instantly. A single boundary on the parent `/app` segment would already be
 * resolved, and React keeps showing the old page inside a navigation transition.
 * `.route-wait` holds it invisible for 150ms so quick pages never flash a skeleton.
 */
export function RouteLoading() {
  return (
    <div className="route-wait" role="status" aria-live="polite">
      <span className="sr-only">Loading</span>
      <div aria-hidden="true">
        <div className="h-12 w-56 rounded-md bg-surface" />
        <div className="mt-4 h-4 w-96 max-w-full rounded-sm bg-surface" />
        <div className="mt-8 h-64 rounded-md border border-line bg-panel" />
      </div>
    </div>
  );
}
