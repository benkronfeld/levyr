import Image from "next/image";

import { CONTACT_HREF } from "@/lib/landing/contact";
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
              src="/levyr-wordmark.png"
              alt="Levyr"
              width={1104}
              height={397}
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
          <p className="footer-meta">
            Want your own version?{" "}
            <a className="footer-contact" href={CONTACT_HREF}>
              Click here
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
