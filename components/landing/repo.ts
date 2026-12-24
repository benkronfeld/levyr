/**
 * Public repository URL shown on the landing page once Levyr is open
 * source. Leave NEXT_PUBLIC_LEVYR_REPO_URL unset until then; the page falls
 * back to its in-page call to action. The old NEXT_PUBLIC_GATHERER_REPO_URL
 * name is still read as a fallback.
 */
function resolveRepoUrl(): string | null {
  const raw = (
    process.env.NEXT_PUBLIC_LEVYR_REPO_URL ?? process.env.NEXT_PUBLIC_GATHERER_REPO_URL
  )?.trim();
  return raw && /^https?:\/\//i.test(raw) ? raw : null;
}

export const REPO_URL: string | null = resolveRepoUrl();
