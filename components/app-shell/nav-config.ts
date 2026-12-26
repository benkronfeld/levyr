export type NavSectionKey = "dashboard" | "leads" | "sequences" | "settings";

export type NavIconKey = "home" | "users" | "send" | "gear";

export interface NavChild {
  label: string;
  href: string;
  /**
   * Index children own the section URL (for example "/leads"). They are active
   * only on an exact pathname match; sibling children match by path prefix.
   */
  index: boolean;
  /**
   * Extra paths that belong to this index child even though they are not
   * nested under its href. Used for sequence detail routes.
   */
  activePrefixes?: readonly string[];
  /** Extra exact-path matcher for index children (for example detail ids). */
  activePattern?: RegExp;
}

/** Matches `/sequences/<uuid>` and its edit, performance, and engagement tabs. */
export const SEQUENCE_DETAIL_PATTERN =
  /^\/sequences\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:\/(?:edit|performance|engagement))?$/i;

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
    key: "dashboard",
    label: "Dashboard",
    href: "/dashboard",
    icon: "home",
    children: [],
  },
  {
    key: "leads",
    label: "Network",
    href: "/leads",
    icon: "users",
    children: [
      { label: "Contacts", href: "/leads", index: true },
      { label: "Companies", href: "/leads/companies", index: false },
    ],
    inlineChildren: true,
  },
  {
    key: "sequences",
    label: "Outreach",
    href: "/sequences",
    icon: "send",
    children: [
      {
        label: "Signals",
        href: "/sequences",
        index: true,
        // The wizard ("/sequences/new") and detail pages belong to this tab,
        // while /sequences/{inbox,engagement,templates} keep their own.
        activePrefixes: ["/sequences/new"],
        activePattern: SEQUENCE_DETAIL_PATTERN,
      },
      { label: "Inbox", href: "/sequences/inbox", index: false },
      { label: "Queue", href: "/sequences/queue", index: false },
      { label: "Templates", href: "/sequences/templates", index: false },
    ],
  },
  {
    key: "settings",
    label: "Settings",
    href: "/settings",
    icon: "gear",
    pinned: true,
    children: [
      { label: "Mailboxes", href: "/settings", index: true },
      { label: "Defaults", href: "/settings/defaults", index: false },
      { label: "Usage", href: "/settings/usage", index: false },
      { label: "Health", href: "/settings/health", index: false },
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

function matchesPrefix(current: string, prefix: string): boolean {
  const normalized = normalizePathname(prefix);
  return current === normalized || current.startsWith(`${normalized}/`);
}

/**
 * Index children match their exact pathname plus any configured extra paths.
 * Sibling children match their own path and any nested path below it.
 */
export function isNavChildActive(child: NavChild, pathname: string): boolean {
  const current = normalizePathname(pathname);
  const href = normalizePathname(child.href);

  if (!child.index) {
    return current === href || current.startsWith(`${href}/`);
  }

  if (current === href) return true;
  if (child.activePattern?.test(current) === true) return true;
  return (child.activePrefixes ?? []).some((prefix) =>
    matchesPrefix(current, prefix),
  );
}
