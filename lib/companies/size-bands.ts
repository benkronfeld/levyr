/*
 * The one shape a company's size is stored and shown in: eight employee-count
 * buckets. Client-safe.
 */

export const COMPANY_SIZE_BUCKETS = [
  "1-10",
  "11-50",
  "51-200",
  "201-500",
  "501-1000",
  "1001-5000",
  "5001-10,000",
  "10,001+",
] as const;

export type CompanySizeBucket = (typeof COMPANY_SIZE_BUCKETS)[number];

/** The largest headcount of every bucket but the open-ended last one. */
const UPPER = [10, 50, 200, 500, 1000, 5000, 10000] as const;

const NUMBER = String.raw`(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(?:\s*([km])(?![a-z]))?`;
/** A number, or two joined as a range. */
const AMOUNT = new RegExp(
  String.raw`${NUMBER}(?:\s*(?:-|–|—|~|to\b|and\b)\s*${NUMBER})?(\s*\+)?`,
  "gi",
);
const HEADCOUNT_WORD = /^\s*(employees?|people|persons?|staff|workers)\b/i;
const MORE_THAN = /(?:\b(?:over|more than|above)|>)\s*$/i;
const LESS_THAN = /(?:\b(?:under|less than|fewer than|below)|<)\s*$/i;

function toNumber(digits: string, decimals = "", suffix = ""): number {
  const scale = { k: 1_000, m: 1_000_000 }[suffix.toLowerCase()] ?? 1;
  return Math.round(Number(digits.replace(/,/g, "") + decimals) * scale);
}

/**
 * The bucket for whatever was written ("9 people", "~300", "10k+", "51–200"),
 * or null when it states no headcount.
 *
 * - One number takes its own bucket. "200+" and "over 200" mean at least 201;
 *   "under 50" means 49.
 * - A range takes the bucket of its midpoint, so one that straddles two
 *   buckets goes where most of it lies: "2-10" is 1-10, "10-50" is 11-50,
 *   "50-200" is 51-200.
 * - With several numbers, the one followed by "employees", "people" or "staff"
 *   wins, else the first.
 */
export function normalizeCompanySize(
  value: string | null | undefined,
): CompanySizeBucket | null {
  if (!value) return null;
  const matches = [...value.matchAll(AMOUNT)];
  const match =
    matches.find((found) =>
      HEADCOUNT_WORD.test(value.slice(found.index + found[0].length)),
    ) ?? matches[0];
  if (match === undefined) return null;

  const [, low, lowDecimals, lowSuffix, high, highDecimals, highSuffix, plus] =
    match;
  let count = toNumber(low!, lowDecimals, lowSuffix);
  if (high !== undefined) {
    const top = toNumber(high, highDecimals, highSuffix);
    // "5-10k" is five to ten thousand.
    if (!lowSuffix && highSuffix) {
      const scaled = toNumber(low!, lowDecimals, highSuffix);
      if (scaled <= top) count = scaled;
    }
    count = Math.round((count + top) / 2);
  }
  const before = value.slice(0, match.index);
  if (plus !== undefined || MORE_THAN.test(before)) count += 1;
  else if (LESS_THAN.test(before)) count -= 1;
  if (count < 1) return null;

  const index = UPPER.findIndex((upper) => count <= upper);
  return COMPANY_SIZE_BUCKETS[index === -1 ? UPPER.length : index]!;
}

/**
 * A stored value as it is shown: its bucket. Older free text that states no
 * headcount is shown as it is rather than dropped.
 */
export function displayCompanySize(value: string | null): string | null {
  return normalizeCompanySize(value) ?? value;
}
