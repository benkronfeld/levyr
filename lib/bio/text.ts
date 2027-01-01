/**
 * Sentence splitting and grounding for bios. Pure and client-safe. A bio's
 * length is measured in lines; see `./lines`.
 */

/** The character range asked of the model, about three header lines. */
export const BIO_TARGET_MIN_CHARS = 140;
export const BIO_TARGET_MAX_CHARS = 165;
/** A typed bio's hard limit; the line count is the real one. */
export const BIO_MAX_CHARS = 220;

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
 * The grounded sentences, at most three, or null when there are none. A
 * sentence that shares fewer than two content tokens with the corpus is treated
 * as invented and dropped. Length is left to `fitBio`.
 */
export function extractGroundedSentences(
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

  return kept.length === 0 ? null : kept.join(" ");
}
