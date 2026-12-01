"use client";

import { useLiveRefresh } from "@/components/app";

type Scope = Parameters<typeof useLiveRefresh>[0][number];

/** Drop into a server page to re-render it when these scopes change. Renders nothing. */
export function LiveRefresh({ scopes }: { scopes: Scope[] }) {
  useLiveRefresh(scopes);
  return null;
}
