import Image from "next/image";

/** The loading screen's spinning Levyr mark. */
export function SpinningMark() {
  return (
    <Image
      src="/levyr-mark.png"
      alt=""
      width={542}
      height={542}
      priority
      className="splash-mark size-7"
    />
  );
}

/** What a page shows while it loads: the mark in the middle of it. */
export function PageSpinner() {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="flex min-h-[calc(100vh-5rem)] items-center justify-center"
    >
      <span className="sr-only">Loading</span>
      <SpinningMark />
    </div>
  );
}
