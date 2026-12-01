import type { Metadata } from "next";
import { Chivo, Chivo_Mono } from "next/font/google";
import "@/styles/tokens.css";

// Self-hosted at build time: no render-blocking request to Google, and it works on a clinic network with no internet.
const sans = Chivo({ subsets: ["latin"], variable: "--font-chivo", display: "swap" });
const mono = Chivo_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-chivo-mono", display: "swap" });

export const metadata: Metadata = {
  title: { default: "PetVerse staff", template: "%s · PetVerse staff" },
  icons: { icon: "/brand/mark.svg" },
  robots: { index: false },
};

export default function StaffRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" className={`${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <body className="min-h-screen bg-bg text-ink">{children}</body>
    </html>
  );
}
