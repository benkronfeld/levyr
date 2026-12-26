import Image from "next/image";

import { DEMO_URL } from "@/lib/landing/demo-url";
import SplittingHeader from "./SplittingHeader";

export default function AnnouncementAndNavigation() {
  return (
    <SplittingHeader>
      <div className="ann-nav-inner">
        <div className="ann-home">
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
    </SplittingHeader>
  );
}
