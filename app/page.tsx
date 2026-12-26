import type { Metadata } from "next";

import LandingPage from "@/components/landing/LandingPage";

export const metadata: Metadata = {
  title: "Levyr: End-to-end networking and outreach platform",
  description:
    "A private, single-user outreach app: find work emails, organize leads into lists, and send Gmail follow-ups that stop on a reply or bounce. Includes a dashboard with a chatbox that answers questions about your data.",
};

export default function Home() {
  return <LandingPage />;
}
