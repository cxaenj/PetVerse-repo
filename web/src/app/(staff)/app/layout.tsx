import type { ReactNode } from "react";
import { AppShell } from "@/components/app/AppShell";
import { THEME_BOOT_SCRIPT } from "@/components/app/theme";

export default function StaffAppLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      <AppShell>{children}</AppShell>
    </>
  );
}
