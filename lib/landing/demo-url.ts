/**
 * Link to the public demo, shown beside Sign in on the landing page. The demo is
 * a separate deployment at demo.levyr.network, or `npm run dev:demo` in local
 * development; NEXT_PUBLIC_DEMO_URL overrides both.
 */
export function toDemoUrl(raw: string | undefined): string | null {
  const value = raw?.trim();
  if (!value || !/^https?:\/\//i.test(value)) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

// Read literally so Next.js inlines the value at build time.
export const DEMO_URL: string | null = toDemoUrl(
  process.env.NEXT_PUBLIC_DEMO_URL ||
    (process.env.NODE_ENV === "development"
      ? "http://localhost:3001"
      : "https://demo.levyr.network"),
);
