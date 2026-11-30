/**
 * Shown by the App Router while a staff page renders on the server. Next.js prefetches
 * this boundary, so a nav click commits instantly instead of waiting on the server.
 * `.route-wait` holds it invisible for 150ms so quick pages never flash a skeleton.
 */
export default function Loading() {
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
