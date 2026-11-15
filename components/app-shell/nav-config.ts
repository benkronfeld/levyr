export type NavSectionKey = "leads" | "sequences" | "finder" | "settings";

export type NavIconKey = "users" | "send" | "search" | "gear";

export interface NavChild {
  label: string;
  href: string;
  /**
   * Index children own the section URL (for example "/leads"). They are active
   * only on an exact pathname match; sibling children match by path prefix.
   */
  index: boolean;
}

export interface NavSection {
  key: NavSectionKey;
  label: string;
  href: string;
  icon: NavIconKey;
  children: NavChild[];
  /**
   * Render children side by side as a segmented control instead of a vertical
   * list. Used by sections with exactly two top-level views (Leads).
   */
  inlineChildren?: boolean;
  /** Pinned sections render at the bottom of the rail, above sign out. */
  pinned?: boolean;
}

export const NAV_SECTIONS: NavSection[] = [
  {
    key: "leads",
    label: "Leads",
    href: "/leads",
    icon: "users",
    children: [
      { label: "People", href: "/leads", index: true },
      { label: "Companies", href: "/leads/companies", index: false },
    ],
    inlineChildren: true,
  },
  {
    key: "sequences",
    label: "Sequences",
    href: "/sequences",
    icon: "send",
    children: [
      { label: "All sequences", href: "/sequences", index: true },
      { label: "Inbox", href: "/sequences/inbox", index: false },
      { label: "Engagement", href: "/sequences/engagement", index: false },
      { label: "Templates", href: "/sequences/templates", index: false },
    ],
  },
  {
    key: "finder",
    label: "Finder",
    href: "/finder",
    icon: "search",
    children: [],
  },
  {
    key: "settings",
    label: "Settings",
    href: "/settings",
    icon: "gear",
    pinned: true,
    children: [
      { label: "Mailboxes", href: "/settings", index: true },
      { label: "Suppression", href: "/settings/suppression", index: false },
      { label: "Defaults", href: "/settings/defaults", index: false },
    ],
  },
];

export const MAIN_NAV_SECTIONS = NAV_SECTIONS.filter((section) => !section.pinned);
export const PINNED_NAV_SECTIONS = NAV_SECTIONS.filter((section) => section.pinned);

/** Normalizes a pathname for comparisons: leading slash kept, trailing slashes removed. */
export function normalizePathname(pathname: string): string {
  if (!pathname || pathname === "/") return "/";
  const withLeadingSlash = pathname.startsWith("/") ? pathname : `/${pathname}`;
  const withoutTrailingSlash = withLeadingSlash.replace(/\/+$/, "");
  return withoutTrailingSlash || "/";
}

/** Returns the nav section key for the first pathname segment, or null. */
export function sectionKeyFromPathname(pathname: string): NavSectionKey | null {
  const [firstSegment] = normalizePathname(pathname).split("/").filter(Boolean);
  if (!firstSegment) return null;
  return NAV_SECTIONS.find((section) => section.key === firstSegment)?.key ?? null;
}

/** Returns the nav section that owns the pathname, or null when it matches none. */
export function sectionForPathname(pathname: string): NavSection | null {
  const key = sectionKeyFromPathname(pathname);
  return key ? (NAV_SECTIONS.find((section) => section.key === key) ?? null) : null;
}

/**
 * Index children match only their exact pathname. Sibling children match their
 * own path and any nested path below it.
 */
export function isNavChildActive(child: NavChild, pathname: string): boolean {
  const current = normalizePathname(pathname);
  const href = normalizePathname(child.href);
  if (child.index) return current === href;
  return current === href || current.startsWith(`${href}/`);
}
