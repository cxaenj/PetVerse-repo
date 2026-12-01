import type { ReactNode } from "react";
import { AppShell } from "@/components/app/AppShell";
import { THEME_BOOT_SCRIPT } from "@/components/app/theme";
import { openFlagCount } from "@/server/clinic";
import { currentUser } from "@/server/session";

export const dynamic = "force-dynamic";

export default async function StaffAppLayout({ children }: { children: ReactNode }) {
  const [user, openFlags] = await Promise.all([currentUser(), openFlagCount()]);
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      <AppShell user={{ name: user.name, role: user.role }} openFlags={openFlags}>
        {children}
      </AppShell>
    </>
  );
}
