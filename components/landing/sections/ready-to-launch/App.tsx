import Image from "next/image";

import { REPO_URL } from "../../repo";

export default function ReadyToLaunch() {
  return (
    <section className="ready" id="ready" aria-labelledby="ready-title">
      <div className="ready-inner">
        <Image
          src="/levyr-logo-vector.png"
          alt=""
          width={4910}
          height={1516}
          className="ready-logo"
        />
        <h2 id="ready-title" className="ready-title">
          Open source.
        </h2>
        <p className="ready-lede">
          The full codebase, database migrations, and self-hosting docs are yours to
          run and change.
        </p>
        <div className="ready-actions">
          {REPO_URL ? (
            <a className="ready-button ready-button--primary" href={REPO_URL}>
              View the source
            </a>
          ) : (
            <a className="ready-button ready-button--primary" href="#inside">
              See what it does
            </a>
          )}
          <a className="ready-button ready-button--ghost" href="/login">
            Sign in
          </a>
        </div>
      </div>
    </section>
  );
}
