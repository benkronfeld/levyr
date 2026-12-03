/**
 * Sentence splitting and grounding for three-sentence bios. Pure and
 * client-safe: shared by the Finder bio and the People/Companies profile bios.
 */

/**
 * The one length limit for every generated bio in the app: the Finder result
 * and the People/Companies profile cards. A bio is capped so it never grows a
 * popup taller and always leaves a normal margin below the text.
 */
export const BIO_MAX_CHARS = 400;
export const BIO_MAX_WORDS = 65;

/** True when `text` is non-empty and within both bio limits. */
export function bioFitsLimits(text: string): boolean {
  const value = text.trim();
  if (value === "") return false;
  return (
    value.length <= BIO_MAX_CHARS &&
    value.split(/\s+/).length <= BIO_MAX_WORDS
  );
}

/**
 * Last-resort hard cap. Truncates at the last full sentence when that keeps
 * most of the budget, otherwise at a word boundary, and marks the cut. Text
 * already under both caps is returned untouched. The pipelines ask the model
 * to condense an over-limit bio first; this only runs when that cannot.
 */
export function capBio(raw: string): string {
  const text = raw.trim();
  if (text === "") return text;

  const words = text.split(/\s+/);
  let value = text;
  let truncatedByWords = false;
  if (words.length > BIO_MAX_WORDS) {
    value = words.slice(0, BIO_MAX_WORDS).join(" ");
    truncatedByWords = true;
  }

  // The ellipsis is part of the cap: a word cut that lands exactly on the
  // limit must fall through to the budgeted cut rather than become 401.
  if (value.length + (truncatedByWords ? 1 : 0) <= BIO_MAX_CHARS) {
    return truncatedByWords
      ? `${value.replace(/[.,;:!?]+$/, "")}…`
      : value;
  }

  const budget = BIO_MAX_CHARS - 1;
  const slice = value.slice(0, budget);
  const sentenceCut = Math.max(
    slice.lastIndexOf(". "),
    slice.lastIndexOf("! "),
    slice.lastIndexOf("? "),
  );
  if (sentenceCut >= Math.floor(budget * 0.6)) {
    return slice.slice(0, sentenceCut + 1);
  }

  const wordCut = slice.lastIndexOf(" ");
  const cut = wordCut > 0 ? slice.slice(0, wordCut) : slice;
  return `${cut.replace(/[.,;:!?]+$/, "")}…`;
}

const ABBREVIATION_PATTERN =
  /\b(Mrs|Mr|Ms|Dr|Prof|St|vs|Ph\.D|U\.S|U\.K|e\.g|i\.e)\./gi;
// Corporate suffixes are abbreviations only before a lowercase continuation;
// "Acme Inc. She …" is a sentence boundary, not an abbreviation.
const SUFFIX_BEFORE_LOWER = /\b(Inc|Ltd|Corp|Co|Jr|Sr)\.(?=\s+[a-z])/g;
const PROTECTED_DOT = "\u0000";

function protectAbbreviations(text: string): string {
  return text
    .replace(ABBREVIATION_PATTERN, (match) =>
      match.replace(/\./g, PROTECTED_DOT),
    )
    .replace(SUFFIX_BEFORE_LOWER, (match) =>
      match.replace(/\./g, PROTECTED_DOT),
    );
}

function restoreAbbreviations(text: string): string {
  return text.split(PROTECTED_DOT).join(".");
}

/** Strips markdown, bullets, numbering, labels, and wrapping quotes. */
export function stripFormatting(raw: string): string {
  let text = raw.replace(/```[a-z]*\n?/gi, "").replace(/```/g, "");
  text = text.replace(/^[ \t]*(?:bio|biography|here is[^:]*)[ \t]*:[ \t]*/i, "");
  text = text.replace(/^[ \t]*(?:[-*•]|\d+[.)])[ \t]+/gm, "");
  // A closing quote after terminal punctuation should not block a split.
  text = text.replace(/([.!?])["”'](?=\s)/g, "$1");
  text = text.replace(/\r\n?/g, "\n");
  text = text.replace(/[ \t]+/g, " ");
  return text.trim();
}

const URL_ONLY = /^https?:\/\//i;
const HAS_LETTER = /[a-z]/i;

/** Splits prose into sentences without breaking on common abbreviations. */
export function splitSentences(raw: string): string[] {
  const protectedText = protectAbbreviations(stripFormatting(raw));
  const parts = protectedText.split(/(?<=[.!?])\s+/);

  return parts
    .map((part) => restoreAbbreviations(part).trim())
    .map((part) => part.replace(/^["“']+|["”']+$/g, "").trim())
    .filter(
      (part) =>
        part !== "" &&
        part.length <= 500 &&
        HAS_LETTER.test(part) &&
        !URL_ONLY.test(part),
    );
}

const STOPWORDS = new Set([
  "the", "and", "that", "with", "from", "this", "they", "their", "them",
  "have", "has", "had", "were", "was", "are", "his", "her", "its", "our",
  "you", "for", "but", "not", "all", "can", "will", "who", "what", "when",
  "where", "which", "while", "also", "been", "being", "into", "over", "than",
  "then", "there", "these", "those", "about", "after", "before", "more",
  "most", "other", "some", "such", "only", "own", "same", "too", "very",
  "just", "now", "one", "two", "three", "first", "new",
]);

function normalizeForMatch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function contentTokens(value: string): string[] {
  return normalizeForMatch(value)
    .split(" ")
    .filter((token) => token.length >= 4 && !STOPWORDS.has(token));
}

/**
 * Returns exactly three grounded sentences, or null. A sentence that shares
 * fewer than two content tokens with the search corpus is treated as invented
 * and dropped. Length is left to the caller: the bio pipelines pass the result
 * to `fitBio`, which condenses an over-limit answer instead of truncating it.
 */
export function extractThreeSentences(
  raw: string,
  corpus: string,
): string | null {
  const corpusTokens = new Set(contentTokens(corpus));
  if (corpusTokens.size === 0) return null;

  const kept: string[] = [];
  const seen = new Set<string>();

  for (const sentence of splitSentences(raw)) {
    const tokens = new Set(contentTokens(sentence));
    let shared = 0;
    for (const token of tokens) {
      if (corpusTokens.has(token)) shared += 1;
    }
    if (shared < 2) continue;

    const key = normalizeForMatch(sentence);
    if (key === "" || seen.has(key)) continue;
    seen.add(key);
    kept.push(sentence);
    if (kept.length === 3) break;
  }

  return kept.length === 3 ? kept.join(" ") : null;
}
