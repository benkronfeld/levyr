/** Keeps em dashes out of chatbox answers. Client-safe and pure. */

/** A run of em-style dashes with the spaces around it, never a newline. */
const EM_DASHES = /[ \t\u00a0]*[\u2014\u2015\u2e3a\u2e3b]+[ \t\u00a0]*/g;

/**
 * Replaces each em dash with the punctuation that reads best where it stands.
 * Hyphens and en dashes are left as they are.
 */
export function stripEmDashes(text: string): string {
  return text.replace(EM_DASHES, (match, offset: number) => {
    const before = text[offset - 1] ?? "\n";
    const after = text[offset + match.length] ?? "\n";
    // At the start of a line it is a bullet, or a signature before a name.
    if (/[\r\n]/.test(before)) {
      const indent = match.match(/^[ \t\u00a0]*/)![0];
      return /\s$/.test(match) ? `${indent}- ` : indent;
    }
    // A dash standing in for a missing value.
    if (before === ":" && /[\r\n.,;)]/.test(after)) return " none";
    if (/[\r\n.,;:!?)\]}”’]/.test(after) || /[([{“‘]/.test(before)) return "";
    if (/\d/.test(before) && /\d/.test(after)) return "–";
    return /[.,;:!?]/.test(before) ? " " : ", ";
  });
}
