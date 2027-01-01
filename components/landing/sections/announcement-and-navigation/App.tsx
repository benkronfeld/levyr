import Image from "next/image";

import { DEMO_URL } from "@/lib/landing/demo-url";

export default function AnnouncementAndNavigation() {
  return (
    <header className="ann-nav">
      <div className="ann-nav-inner">
        <div className="ann-home">
          <a className="ann-brand" href="#top" aria-label="Levyr home">
            <Image
              src="/levyr-wordmark.png"
              alt="Levyr"
              width={1094}
              height={352}
              priority
              className="ann-logo"
            />
          </a>
        </div>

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
