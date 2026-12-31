/** True once fonts, images and the page's own loading states are done. */
export function isPageReady(): boolean {
  const main = document.getElementById("main-content");
  return (
    main !== null &&
    document.readyState === "complete" &&
    document.fonts.status === "loaded" &&
    // Every loading state in the app is marked this way.
    main.querySelector('[role="status"][aria-label="Loading"]') === null &&
    // A lazy image off screen never loads, so it is not waited for.
    Array.from(main.querySelectorAll("img")).every(
      (image) => image.complete || image.loading === "lazy",
    )
  );
}
