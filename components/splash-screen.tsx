"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

import { isPageReady } from "@/lib/splash/page-ready";
import { FADE_MS, POLL_MS, shouldLeave } from "@/lib/splash/timing";

/** Covers the app on every full page load, until the first page is ready. */
export function SplashScreen() {
  // Held from the first render: a later refresh must not end or restart it.
  const [phase, setPhase] = useState<"loading" | "leaving" | "done">("loading");

  const cover = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (phase !== "loading") return;
    // Counted from when the cover appeared, which can be well before this
    // code ran: its `splash-expire` animation has been timing it since.
    const shownFor = Number(
      cover.current?.getAnimations()[0]?.currentTime ?? 0,
    );
    const started = performance.now() - shownFor;
    const timer = setInterval(() => {
      const waited = performance.now() - started;
      if (shouldLeave(waited, isPageReady())) {
        setPhase("leaving");
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== "leaving") return;
    const timer = setTimeout(() => setPhase("done"), FADE_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  if (phase === "done") return null;

  return (
    <div
      ref={cover}
      role="status"
      aria-label="Loading"
      data-splash={phase}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black transition-opacity duration-400 data-[splash=leaving]:pointer-events-none data-[splash=leaving]:opacity-0"
    >
      <Image
        src="/levyr-mark.png"
        alt=""
        width={437}
        height={544}
        priority
        className="splash-mark h-8 w-auto"
      />
    </div>
  );
}
