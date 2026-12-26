import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Instrument_Sans } from "next/font/google";
import "./globals.css";
import { INTRO_SEEN_SCRIPT } from "@/components/dashboard/intro";

const instrumentSans = Instrument_Sans({
  subsets: ["latin"],
  weight: "variable",
  variable: "--font-instrument-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Levyr",
  description: "Private outreach and lead-gen",
};

export const viewport: Viewport = {
  themeColor: "#121212",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The script below may add an attribute here before React loads.
    <html lang="en" suppressHydrationWarning>
      <body className={instrumentSans.variable}>
        <script dangerouslySetInnerHTML={{ __html: INTRO_SEEN_SCRIPT }} />
        {children}
      </body>
    </html>
  );
}
