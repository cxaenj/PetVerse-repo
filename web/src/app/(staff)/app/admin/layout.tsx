import type { ReactNode } from "react";
import { PageHeader } from "@/components/app";
import { AdminNav } from "./_ui/AdminNav";

export const dynamic = "force-dynamic";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div>
      <PageHeader title="Admin" description="System setup and management" />
      <AdminNav />
      {children}
    </div>
  );
}
