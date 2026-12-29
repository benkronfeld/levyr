import type { Metadata } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell/app-shell";
import { SidebarSlotProvider } from "@/components/app-shell/sidebar-slot";
import { DemoShell } from "@/components/demo/demo-shell";
import { PhoneGate } from "@/components/phone-gate";
import { SplashScreen } from "@/components/splash-screen";
import { requireOwner } from "@/lib/auth/current-user";
import { OPENED_COOKIE, SPLASH_COOKIE } from "@/lib/auth/splash";
import { isDemo } from "@/lib/demo/mode";
import { getProfile } from "@/lib/supabase/account";

export const dynamic = "force-dynamic";

export const metadata: Metadata = isDemo()
  ? { robots: { index: false, follow: false } }
  : {};

export default async function AppLayout({ children }: { children: ReactNode }) {
  // On the way in (sign-in or the demo's entry redirect), and on the first load
  // of a browser session that goes straight to a page.
  const entering = async () => {
    const jar = await cookies();
    return jar.has(SPLASH_COOKIE) || !jar.has(OPENED_COOKIE);
  };
  if (isDemo()) {
    return (
      <PhoneGate>
        <SplashScreen show={await entering()} />
        <DemoShell>
          <SidebarSlotProvider>
            <AppShell demo>{children}</AppShell>
          </SidebarSlotProvider>
        </DemoShell>
      </PhoneGate>
    );
  }
  const owner = await requireOwner();
  const profile = await getProfile();
  const account = {
    name: profile.full_name || owner.email,
    photo: profile.photo ?? owner.avatarUrl ?? null,
  };
  return (
    <PhoneGate>
      <SplashScreen show={await entering()} />
      <SidebarSlotProvider>
        <AppShell account={account}>{children}</AppShell>
      </SidebarSlotProvider>
    </PhoneGate>
  );
}
