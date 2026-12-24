import type { Metadata } from "next";

import LandingPage from "@/components/landing/LandingPage";

export const metadata: Metadata = {
  title: "Levyr — Follow-ups that know when to stop",
  description:
    "Levyr is a private, single-user outreach platform for finding work emails, organizing leads, and sending sequenced follow-ups from your own Gmail.",
};

export default function Home() {
  return <LandingPage />;
}
