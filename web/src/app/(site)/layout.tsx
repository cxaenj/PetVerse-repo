import type { Metadata } from "next";

// Showcase root layout. Loads the design-taste-frontend kit as plain files (never bundled).
// WP-D owns the body content; keep the html data attributes and metas below.
export const metadata: Metadata = {
  title: "PetVerse: NFC intake scale for vet clinics",
  description: "Reads the pet's tag, weighs up to 50 kg and saves the weight to today's visit.",
  icons: { icon: "/brand/mark.svg" },
  other: { "page-type": "product", "site-kind": "tech" },
};

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-type="product" data-radius="soft" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Chivo:wght@400..700&family=Chivo+Mono:wght@400..500&display=swap" rel="stylesheet" />
        <link rel="stylesheet" href="/assets/system.css" />
        <link rel="stylesheet" href="/assets/ui/cards.css" />
        <link rel="stylesheet" href="/assets/motion/motion.css" />
        <link rel="stylesheet" href="/assets/layout/layout.css" />
        <link rel="stylesheet" href="/assets/icons/icon.css" />
        <link rel="stylesheet" href="/site/site.css" />
      </head>
      <body>{children}</body>
    </html>
  );
}
