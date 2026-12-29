/** The owner's profile (Settings > Profile). Client-safe. */

export const LINK_FIELDS = [
  { key: "linkedin_url", label: "LinkedIn", placeholder: "linkedin.com/in/you" },
  { key: "instagram_url", label: "Instagram", placeholder: "instagram.com/you" },
  { key: "github_url", label: "GitHub", placeholder: "github.com/you" },
  { key: "website_url", label: "Website", placeholder: "yoursite.com" },
] as const;

export type LinkKey = (typeof LINK_FIELDS)[number]["key"];

export type Profile = Record<LinkKey, string | null> & {
  full_name: string | null;
  /** A small JPEG data URL. */
  photo: string | null;
};

export const EMPTY_PROFILE: Profile = {
  full_name: null,
  photo: null,
  linkedin_url: null,
  instagram_url: null,
  github_url: null,
  website_url: null,
};

export interface ProfileDocument {
  id: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  created_at: string;
}
