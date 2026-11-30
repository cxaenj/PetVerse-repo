import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-6 text-center">
      <h1 className="text-2xl font-semibold text-ink">404 · Page Not Found</h1>
      <p className="mt-2 text-sm text-muted">The requested page or resource could not be found.</p>
      <Link
        href="/app/pets"
        className="mt-4 rounded-sm bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink hover:bg-accent/90"
      >
        Back to pets
      </Link>
    </div>
  );
}
