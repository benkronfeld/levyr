import Image from "next/image";

import { DEMO_URL } from "@/lib/landing/demo-url";

const FOOTER_LINKS = [
  { href: "/login", label: "Sign in" },
  ...(DEMO_URL ? [{ href: DEMO_URL, label: "Demo" }] : []),
];

export default function Footer() {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div className="footer-top">
          <a className="footer-brand" href="#top" aria-label="Levyr home">
            <Image
              src="/levyr-logo-vector.png"
              alt="Levyr"
              width={4910}
              height={1516}
              className="footer-logo"
            />
          </a>
          <nav className="footer-links" aria-label="Footer">
            {FOOTER_LINKS.map((link) => (
              <a key={link.href} href={link.href} className="footer-link">
                {link.label}
              </a>
            ))}
          </nav>
        </div>
        <div className="footer-bottom">
          <p className="footer-copy">&copy; 2026 Levyr. A private, single-user outreach tool.</p>
          <p className="footer-meta">Next.js, Supabase, and the Gmail API.</p>
        </div>
      </div>
    </footer>
  );
}
