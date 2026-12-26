/** Where to send the user when no safe destination was supplied. */
export const DEFAULT_NEXT_PATH = "/dashboard";

const MAX_PATH_LENGTH = 2048;

// C0 controls (including CR/LF and tab) plus DEL. These must never reach a
// Location header or a hidden form field.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

/**
 * Validates a post-login `next` value.
 *
 * Only same-origin relative paths are allowed: the value must begin with a
 * single `/`, must not be protocol-relative (`//`), must not contain a
 * backslash, and must not contain control characters. Absolute URLs
 * (`http://`, `https://`) and pseudo-schemes (`javascript:`) are rejected
 * because they do not begin with `/`. Anything suspicious falls back to
 * `DEFAULT_NEXT_PATH` rather than returning a partial value.
 */
export function safeNextPath(value: unknown): string {
  if (typeof value !== "string") return DEFAULT_NEXT_PATH;

  // Check the raw value: trimming must not turn a control character into an
  // acceptable path.
  if (CONTROL_CHARACTERS.test(value)) return DEFAULT_NEXT_PATH;

  const path = value.trim();

  if (path === "" || path.length > MAX_PATH_LENGTH) return DEFAULT_NEXT_PATH;
  if (!path.startsWith("/")) return DEFAULT_NEXT_PATH;
  if (path.startsWith("//")) return DEFAULT_NEXT_PATH;
  if (path.includes("\\")) return DEFAULT_NEXT_PATH;

  // Encoded separators can be decoded after the check; reject them outright.
  if (/%2f|%5c/i.test(path)) return DEFAULT_NEXT_PATH;

  const lower = path.toLowerCase();
  const blocked =
    lower === "/" ||
    lower === "/api" ||
    lower.startsWith("/api/") ||
    lower.startsWith("/api?") ||
    lower.startsWith("/api#") ||
    lower === "/login" ||
    lower.startsWith("/login/") ||
    lower.startsWith("/login?") ||
    lower.startsWith("/login#") ||
    lower === "/_next" ||
    lower.startsWith("/_next/") ||
    lower.startsWith("/_next?") ||
    lower.startsWith("/_next#");

  if (blocked) return DEFAULT_NEXT_PATH;

  return path;
}
