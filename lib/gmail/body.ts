import type { GmailThreadPayloadPart } from "./types";

/**
 * Gmail returns message bodies as unpadded base64url, but some senders and
 * proxies emit standard base64, so accept both alphabets. Odd input decodes to
 * whatever Buffer can salvage rather than throwing.
 */
export function decodeBase64Url(data: string): string {
  if (typeof data !== "string" || data === "") return "";
  try {
    return Buffer.from(data, "base64url").toString("utf8");
  } catch {
    return "";
  }
}

/** Collapses CRLF to LF and drops trailing whitespace-only lines. */
function normalizeBody(text: string): string {
  return text.replace(/\r\n?/g, "\n").replace(/\s+$/, "");
}

/**
 * Walks the MIME tree depth-first and returns the first HTML and the first
 * plain-text body it finds. The walk prefers HTML when both exist; callers
 * fall back to plain text when HTML is absent.
 */
export function extractBodies(payload: GmailThreadPayloadPart | null): {
  html: string | null;
  text: string | null;
} {
  let html: string | null = null;
  let text: string | null = null;

  const walk = (part: GmailThreadPayloadPart): void => {
    // A malformed runtime payload can still slip past the types.
    if (!part || typeof part !== "object") return;

    const mimeType =
      typeof part.mimeType === "string"
        ? part.mimeType.split(";")[0]?.trim().toLowerCase() ?? ""
        : "";

    // A part can carry both a body and child parts; take the body first, then
    // recurse either way.
    if (typeof part.bodyData === "string") {
      if (mimeType === "text/html" && html === null) {
        const decoded = normalizeBody(decodeBase64Url(part.bodyData));
        if (decoded !== "") html = decoded;
      } else if (mimeType === "text/plain" && text === null) {
        const decoded = normalizeBody(decodeBase64Url(part.bodyData));
        if (decoded !== "") text = decoded;
      }
    }

    if (Array.isArray(part.parts)) {
      for (const child of part.parts) walk(child);
    }
  };

  if (payload) walk(payload);
  return { html, text };
}
