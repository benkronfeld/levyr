import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell/app-shell";
import { SidebarSlotProvider } from "@/components/app-shell/sidebar-slot";
import { DemoShell } from "@/components/demo/demo-shell";
import { PhoneGate } from "@/components/phone-gate";
import { SplashScreen } from "@/components/splash-screen";
import { requireOwner } from "@/lib/auth/current-user";
import { isDemo } from "@/lib/demo/mode";
import { getProfile } from "@/lib/supabase/account";
import { getPhotoSource } from "@/lib/supabase/profile-photo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = isDemo()
  ? { robots: { index: false, follow: false } }
  : {};

export default async function AppLayout({ children }: { children: ReactNode }) {
  // The loading screen lives here because every full load and the sign-in
  // navigation mount this layout, and in-app navigation never remounts it.
  if (isDemo()) {
    return (
      <PhoneGate>
        <SplashScreen />
        <DemoShell>
          <SidebarSlotProvider>
            <AppShell demo>{children}</AppShell>
          </SidebarSlotProvider>
        </DemoShell>
      </PhoneGate>
    );
  }
  const owner = await requireOwner();
  const [profile, photoSource] = await Promise.all([
    getProfile(),
    getPhotoSource(),
  ]);
  const account = {
    name: profile.full_name || owner.email,
    photo: profile.photo ?? owner.avatarUrl ?? null,
    photoReady: photoSource.ready,
  };
  return (
    <PhoneGate>
      <SplashScreen />
      <SidebarSlotProvider>
        <AppShell account={account}>{children}</AppShell>
      </SidebarSlotProvider>
    </PhoneGate>
  );
}
