/**
 * The names in the Edit panel's comma-separated Tags box. A stored tag may
 * itself contain a comma, so one still written in full stays whole. Pure.
 */
export function typedTagNames(
  typed: string,
  stored: readonly string[],
): string[] {
  let rest = typed;
  const whole: string[] = [];
  for (const name of stored) {
    if (!name.includes(",") || !rest.includes(name)) continue;
    whole.push(name);
    rest = rest.replace(name, "");
  }
  return [...whole, ...rest.split(",").filter((part) => part.trim() !== "")];
}
