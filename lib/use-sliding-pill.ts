"use client";

import { useEffect, useRef, useState } from "react";

import { useIsomorphicLayoutEffect } from "@/lib/use-isomorphic-layout-effect";

/**
 * Position of the sliding pill behind a segmented control's active tab. The
 * pill is sized to the active tab, so a longer label gets a wider rectangle.
 * Give each tab's element to `tabRefs` at its index; the tabs' offset parent
 * must be the element the pill is positioned in.
 */
export function useSlidingPill(activeIndex: number) {
  const [pill, setPill] = useState<{ left: number; width: number } | null>(
    null,
  );
  const [measureTick, setMeasureTick] = useState(0);
  const tabRefs = useRef<(HTMLAnchorElement | null)[]>([]);

  useIsomorphicLayoutEffect(() => {
    const tab = activeIndex >= 0 ? tabRefs.current[activeIndex] : null;
    if (!tab) return;

    const next = { left: tab.offsetLeft, width: tab.offsetWidth };
    setPill((current) =>
      current !== null &&
      current.left === next.left &&
      current.width === next.width
        ? current
        : next,
    );
  }, [activeIndex, measureTick]);

  useEffect(() => {
    const remeasure = () => setMeasureTick((tick) => tick + 1);
    window.addEventListener("resize", remeasure);
    let cancelled = false;
    if (document.fonts) {
      void document.fonts.ready.then(() => {
        if (!cancelled) remeasure();
      });
    }
    return () => {
      cancelled = true;
      window.removeEventListener("resize", remeasure);
    };
  }, []);

  return { pill, tabRefs };
}
