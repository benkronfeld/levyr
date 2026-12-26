/** The demo's stand-in for a generated bio. No lookup, no paid call. */
export function sampleBio(name: string, kind: "person" | "company"): string {
  const subject = kind === "person" ? "contact" : "company";
  return `Sample: ${name} is a ${subject} in this demo. A real bio would summarize public web results. Nothing was looked up.`;
}
