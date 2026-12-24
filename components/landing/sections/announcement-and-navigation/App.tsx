import Image from "next/image";

import { REPO_URL } from "../../repo";

const NAV_LINKS = [
  { href: "#inside", label: "What it does" },
  { href: "#how", label: "How it works" },
  { href: "#stack", label: "Stack" },
  ...(REPO_URL ? [{ href: REPO_URL, label: "Source" }] : []),
];

export default function AnnouncementAndNavigation() {
  return (
    <header className="ann-nav">
      <div className="ann-nav-inner">
        <a className="ann-brand" href="#top" aria-label="Levyr home">
          <Image
            src="/levyr-logo-vector.png"
            alt="Levyr"
            width={4910}
            height={1516}
            priority
            className="ann-logo"
          />
        </a>

        <nav className="ann-links" aria-label="Landing page sections">
          {NAV_LINKS.map((link) => (
            <a key={link.href} href={link.href} className="ann-link">
              {link.label}
            </a>
          ))}
        </nav>

        <div className="ann-actions">
          <a className="ann-signin" href="/login">
            Sign in
          </a>
        </div>
      </div>
    </header>
  );
}
