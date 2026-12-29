/** A query parameter, trimmed; a blank one counts as absent. */
export function param(
  params: URLSearchParams,
  name: string,
): string | undefined {
  return params.get(name)?.trim() || undefined;
}
