"use client";

import { useEffect, useState } from "react";

const WORDS = [
  "Canoodling",
  "Percolating",
  "Noodling",
  "Rummaging",
  "Conjuring",
  "Marinating",
] as const;

const EVERY_MS = 2_600;

/** What every wait says, moving on so a long one still looks alive. */
export function LoadingWord() {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const timer = setInterval(
      () => setIndex((current) => (current + 1) % WORDS.length),
      EVERY_MS,
    );
    return () => clearInterval(timer);
  }, []);

  return `${WORDS[index]}…`;
}
