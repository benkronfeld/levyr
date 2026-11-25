/**
 * Pure prompt building and post-processing for the three-sentence Finder bio.
 * Client-safe: no network or environment access here.
 *
 * The implementation lives in `lib/bio/` because the People and Companies
 * profile bios use the same prompts, splitting, and grounding. These exports
 * keep the Finder's existing entry point stable.
 */

export {
  PERSON_BIO_INSTRUCTIONS as BIO_INSTRUCTIONS,
  buildPersonBioPrompt as buildBioPrompt,
} from "@/lib/bio/prompts";
export {
  extractThreeSentences,
  splitSentences,
  stripFormatting,
} from "@/lib/bio/text";
