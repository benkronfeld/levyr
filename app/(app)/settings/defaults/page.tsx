import type { Metadata } from "next";

import { PlaceholderPage } from "@/components/placeholder-page";

export const metadata: Metadata = { title: "Defaults" };

export default function DefaultsPage() {
  return <PlaceholderPage title="Defaults" milestone="M4" />;
}
