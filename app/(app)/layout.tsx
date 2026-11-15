import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell/app-shell";
import { SidebarSlotProvider } from "@/components/app-shell/sidebar-slot";
import { requireOwner } from "@/lib/auth/current-user";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  await requireOwner();
  return (
    <SidebarSlotProvider>
      <AppShell>{children}</AppShell>
    </SidebarSlotProvider>
  );
}
