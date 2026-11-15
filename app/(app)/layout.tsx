import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell/app-shell";
import { requireOwner } from "@/lib/auth/current-user";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireOwner();
  return <AppShell ownerEmail={user.email}>{children}</AppShell>;
}
