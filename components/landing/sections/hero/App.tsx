import { GlyphBackground } from "@/components/ui/backgrounds-glyph";

import { REPO_URL } from "../../repo";

export default function Hero() {
  return (
    <section className="hero" aria-labelledby="hero-title">
      <GlyphBackground
        className="hero-glyphs"
        glowColor="#ffffff"
        shapeColor="#ffffff"
        aria-hidden="true"
      />
      <div className="hero-inner">
        <div className="hero-copy">
          <h1 id="hero-title" className="hero-title">
            Make the most out of your network.
          </h1>
          <p className="hero-lede">
            Levyr finds work emails, keeps your leads in order, and sends sequenced
            follow-ups from your own Gmail. It stops the moment someone replies, bounces,
            or unsubscribes.
          </p>
          <div className="hero-actions">
            {REPO_URL ? (
              <a className="hero-button hero-button--primary" href={REPO_URL}>
                View the source
              </a>
            ) : (
              <a className="hero-button hero-button--primary" href="#inside">
                See what it does
              </a>
            )}
            <a className="hero-button hero-button--ghost" href="/login">
              Sign in
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
