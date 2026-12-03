import "server-only";

import { generatePlainText } from "@/lib/ai/deepseek";

import { BIO_SHORTEN_INSTRUCTIONS, buildBioShortenPrompt } from "./prompts";
import { bioFitsLimits, capBio, extractThreeSentences } from "./text";

/**
 * Returns a grounded three-sentence bio within the word and character limits.
 *
 * The model's own answer is used when it already fits. When it does not, the
 * model is asked once to condense it (never the app truncating it), and the
 * rewrite is re-grounded against the same corpus. A failed, ungrounded, or
 * still-too-long rewrite falls back to `capBio` so the answer can never exceed
 * the limits. Returns null when the answer is not grounded at all.
 */
export async function fitBio(
  raw: string,
  corpus: string,
): Promise<string | null> {
  const extracted = extractThreeSentences(raw, corpus);
  if (extracted === null) return null;
  if (bioFitsLimits(extracted)) return extracted;

  try {
    const shortened = await generatePlainText({
      instructions: BIO_SHORTEN_INSTRUCTIONS,
      prompt: buildBioShortenPrompt(extracted),
      temperature: 0,
    });
    const adjusted = extractThreeSentences(shortened, corpus);
    if (adjusted !== null) return capBio(adjusted);
  } catch (error) {
    // The bio already exists; a failed rewrite must not fail the generation.
    console.error(
      "bio shorten failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
  }

  return capBio(extracted);
}
