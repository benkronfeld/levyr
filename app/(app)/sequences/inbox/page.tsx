import type { Metadata } from "next";

import { PlaceholderPage } from "@/components/placeholder-page";

export const metadata: Metadata = { title: "Inbox" };

export default function InboxPage() {
  return <PlaceholderPage title="Inbox" milestone="M6" />;
}
