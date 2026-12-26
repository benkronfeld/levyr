/**
 * What a form field accepts while it is being typed into, so a badly formed
 * value cannot be entered. The Zod schemas still validate on save.
 */

/** True for a `+` country code other than the US one. */
export function isForeignNumber(value: string): boolean {
  return /^[\s(]*\+(?!\s*\(?\s*1)/.test(value);
}

/** Digits only, shaped as (123) 456-7890 while typing. */
export function formatPhoneInput(value: string): string {
  // Left as typed, so validation rejects it instead of saving other digits.
  if (isForeignNumber(value)) return value.replace(/^\s+/, "");
  let digits = value.replace(/\D/g, "");
  // A leading country code 1 is dropped; US numbers never start with 1.
  if (digits.startsWith("1")) digits = digits.slice(1);
  digits = digits.slice(0, 10);
  if (digits.length === 0) return "";
  if (digits.length <= 3) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

/** Fields that can never contain a space. */
const NO_SPACES = new Set(["email", "linkedin_url", "website", "identifier"]);

export function sanitizeInput(field: string, value: string): string {
  if (field === "phone") return formatPhoneInput(value);
  if (NO_SPACES.has(field)) return value.replace(/\s+/g, "");
  // A value cannot start with a space.
  return value.replace(/^\s+/, "");
}
