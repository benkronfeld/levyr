"use client";

import { useEffect, useState, type ReactNode } from "react";

/** How close the headline may come to the bar before the bar splits. */
const CLEARANCE = 24;

/** The nav bar, which parts in two before it would cover the headline. */
export default function SplittingHeader({ children }: { children: ReactNode }) {
  const [split, setSplit] = useState(false);

  useEffect(() => {
    function update() {
      const title = document.getElementById("hero-title");
      const nav = document.querySelector(".ann-nav");
      if (!title || !nav) return;
      const reach =
        title.getBoundingClientRect().top +
        window.scrollY -
        nav.getBoundingClientRect().bottom -
        CLEARANCE;
      // A tall window cannot scroll the headline up to the bar, so there the
      // split comes at the end of the page.
      const end = document.documentElement.scrollHeight - window.innerHeight;
      const at = Math.max(1, Math.min(reach, end - CLEARANCE));
      setSplit(window.scrollY >= at);
    }

    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return (
    <header className="ann-nav" data-split={split || undefined}>
      {children}
    </header>
  );
}
