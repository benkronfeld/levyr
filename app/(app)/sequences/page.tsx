import type { Metadata } from "next";

import { PlaceholderPage } from "@/components/placeholder-page";

export const metadata: Metadata = { title: "Sequences" };

export default function AllSequencesPage() {
  return <PlaceholderPage title="All sequences" milestone="M5" />;
}
