import Image from "next/image";

const FOOTER_LINKS = [
  { href: "#inside", label: "What it does" },
  { href: "#how", label: "How it works" },
  { href: "#stack", label: "Stack" },
  { href: "/login", label: "Sign in" },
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
          <p className="footer-copy">&copy; 2026 Levyr. Private outreach, in the open.</p>
          <p className="footer-meta">Next.js, Supabase, and the Gmail API.</p>
        </div>
      </div>
    </footer>
  );
}
