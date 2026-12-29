"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

import { OPENED_COOKIE, SPLASH_COOKIE } from "@/lib/auth/splash";

/** Two rounds of the mark's rest-then-spin, as timed in `globals.css`. */
const MIN_MS = 3600;
/** However slow the page is, the loading screen is gone by ten seconds. */
const MAX_MS = 10_000 - 400; // the fade is part of the ten
const FADE_MS = 400;
const POLL_MS = 150;

/** True once fonts, images and the page's own loading states are done. */
function isPageReady(): boolean {
  const main = document.getElementById("main-content");
  return (
    main !== null &&
    document.readyState === "complete" &&
    document.fonts.status === "loaded" &&
    // Every skeleton in the app is marked this way.
    main.querySelector('[role="status"][aria-label="Loading"]') === null &&
    // A lazy image off screen never loads, so it is not waited for.
    Array.from(main.querySelectorAll("img")).every(
      (image) => image.complete || image.loading === "lazy",
    )
  );
}

/** Covers the app while its first page loads. */
export function SplashScreen({ show }: { show: boolean }) {
  // Held from the first render: a later refresh must not end or restart it.
  const [phase, setPhase] = useState<"loading" | "leaving" | "done">(
    show ? "loading" : "done",
  );

  const cover = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (phase !== "loading") return;
    document.cookie = `${SPLASH_COOKIE}=; Max-Age=0; Path=/`;
    document.cookie = `${OPENED_COOKIE}=1; Path=/; SameSite=Lax`;
    // Counted from when the cover appeared, which can be well before this
    // code ran: its `splash-expire` animation has been timing it since.
    const shownFor = Number(
      cover.current?.getAnimations()[0]?.currentTime ?? 0,
    );
    const started = performance.now() - shownFor;
    const timer = setInterval(() => {
      const waited = performance.now() - started;
      if (waited >= MAX_MS || (waited >= MIN_MS && isPageReady())) {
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
