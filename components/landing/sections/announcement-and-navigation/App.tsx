import Image from "next/image";

import { DEMO_URL } from "@/lib/landing/demo-url";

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

        <div className="ann-actions">
          {DEMO_URL ? (
            <a className="ann-demo" href={DEMO_URL}>
              Demo
            </a>
          ) : null}
          <a className="ann-signin" href="/login">
            Sign in
          </a>
        </div>
      </div>
    </header>
  );
}
