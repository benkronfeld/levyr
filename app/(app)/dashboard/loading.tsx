import { SidebarSlot } from "@/components/app-shell/sidebar-slot";
import { DashboardFrame } from "@/components/dashboard/dashboard-frame";

export default function DashboardLoading() {
  return (
    <DashboardFrame role="status" aria-label="Loading">
      <span className="sr-only">Loading</span>
      {/* Holds the chats sidebar open so the page does not shift. */}
      <SidebarSlot>{null}</SidebarSlot>
      <div className="h-8 w-56 max-w-full animate-pulse rounded bg-secondary" />
      <div className="flex flex-1 flex-col justify-center pb-24">
        <div className="mx-auto h-32 w-full max-w-3xl animate-pulse rounded-3xl bg-card" />
      </div>
    </DashboardFrame>
  );
}
