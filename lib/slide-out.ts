const SLIDE_MS = 240;
/** Long enough for the deleted rows to have left the page. */
const SCROLL_HELD_MS = 1200;

/**
 * Slides the elements marked `data-slide-id` out from left to right, ahead of a
 * delete. They stay out until removed; the returned call brings them back when
 * the delete did not go through.
 */
export async function slideOut(
  ids: readonly string[],
  { duration = SLIDE_MS, easing = "cubic-bezier(0.45, 0, 0.55, 1)" } = {},
): Promise<() => void> {
  const elements = ids.flatMap((id) => [
    ...document.querySelectorAll<HTMLElement>(
      `[data-slide-id="${CSS.escape(id)}"]`,
    ),
  ]);
  if (
    elements.length === 0 ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    return () => {};
  }

  // What has slid away must not leave something to scroll to.
  const scrollers = new Set(
    elements.flatMap(
      (element) =>
        element.closest<HTMLElement>(
          '[data-slot="table-container"], [data-slide-clip]',
        ) ?? [],
    ),
  );
  for (const scroller of scrollers) scroller.style.overflowX = "hidden";
  const release = () => {
    for (const scroller of scrollers) scroller.style.overflowX = "";
  };

  const animations = elements.map((element) =>
    element.animate(
      [
        { transform: "translateX(0)", opacity: 1 },
        { transform: "translateX(100%)", opacity: 0 },
      ],
      {
        duration,
        easing,
        fill: "forwards",
      },
    ),
  );
  await Promise.allSettled(animations.map((animation) => animation.finished));
  const timer = setTimeout(release, SCROLL_HELD_MS);

  return () => {
    clearTimeout(timer);
    release();
    for (const animation of animations) animation.cancel();
  };
}
