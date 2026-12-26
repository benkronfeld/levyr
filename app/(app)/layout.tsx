import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell/app-shell";
import { SidebarSlotProvider } from "@/components/app-shell/sidebar-slot";
import { DemoShell } from "@/components/demo/demo-shell";
import { PhoneGate } from "@/components/phone-gate";
import { requireOwner } from "@/lib/auth/current-user";
import { isDemo } from "@/lib/demo/mode";

export const dynamic = "force-dynamic";

export const metadata: Metadata = isDemo()
  ? { robots: { index: false, follow: false } }
  : {};

export default async function AppLayout({ children }: { children: ReactNode }) {
  if (isDemo()) {
    return (
      <PhoneGate>
        <DemoShell>
          <SidebarSlotProvider>
            <AppShell demo>{children}</AppShell>
          </SidebarSlotProvider>
        </DemoShell>
      </PhoneGate>
    );
  }
  await requireOwner();
  return (
    <PhoneGate>
      <SidebarSlotProvider>
        <AppShell>{children}</AppShell>
      </SidebarSlotProvider>
    </PhoneGate>
  );
}
