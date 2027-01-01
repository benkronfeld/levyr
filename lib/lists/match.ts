/** Guesses which list a few typed, possibly misspelled, letters mean. */

/** The share of the typed letters that may be wrong before nothing matches. */
const MAX_ERROR_RATE = 0.4;

const words = (value: string) =>
  value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * The fewest edits (swapped neighbours count once) that turn `typed` into the
 * start of `target`, or with `anywhere`, into any stretch of it.
 */
function distance(typed: string, target: string, anywhere = false): number {
  let before: number[] = [];
  let previous = Array.from({ length: target.length + 1 }, (_, j) =>
    anywhere ? 0 : j,
  );
  for (let i = 1; i <= typed.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= target.length; j += 1) {
      const same = typed[i - 1] === target[j - 1];
      let best = Math.min(
        previous[j]! + 1,
        row[j - 1]! + 1,
        previous[j - 1]! + (same ? 0 : 1),
      );
      if (
        i > 1 &&
        j > 1 &&
        typed[i - 1] === target[j - 2] &&
        typed[i - 2] === target[j - 1]
      ) {
        best = Math.min(best, before[j - 2]! + 1);
      }
      row.push(best);
    }
    before = previous;
    previous = row;
  }
  return Math.min(...previous);
}

/** Lower is closer; null when the name is not what was meant. */
function score(typed: string[], name: string[]): number | null {
  const text = typed.join("");
  const full = name.join("");
  // One or two letters are too few to forgive a mistake.
  const limit = text.length < 3 ? 0 : MAX_ERROR_RATE;
  if (full === "") return null;

  // As one run of letters: "tec netwa" against "technetwork".
  const start = distance(text, full) / text.length;
  // Later in the name, or word by word in any order.
  const inside = distance(text, full, true) / text.length + 0.05;
  const byWord =
    typed.reduce(
      (total, word) =>
        total + Math.min(...name.map((part) => distance(word, part))),
      0,
    ) /
      text.length +
    0.1;
  // Initials: "tn" for Tech Network.
  const initials = name.map((part) => part[0]).join("");
  const short = name.length > 1 && initials === text ? 0.15 : Infinity;

  const best = Math.min(start, inside, byWord, short);
  if (best > limit + (limit === 0 ? 0.15 : 0.1)) return null;
  // Between equals, the name nearest the typed length.
  return best + Math.abs(full.length - text.length) / 1000;
}

export function matchList<T extends { name: string }>(
  options: readonly T[],
  typed: string,
): T | undefined {
  const query = words(typed);
  if (query.length === 0) return undefined;

  let found: T | undefined;
  let lowest = Infinity;
  for (const option of options) {
    const value = score(query, words(option.name));
    if (value !== null && value < lowest) {
      found = option;
      lowest = value;
    }
  }
  return found;
}
