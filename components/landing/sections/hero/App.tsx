import { DEMO_URL } from "@/lib/landing/demo-url";
import AsciiWave from "./AsciiWave";

export default function Hero() {
  return (
    <section className="hero" aria-labelledby="hero-title">
      <AsciiWave />
      <div className="hero-inner">
        <div className="hero-copy">
          <h1 id="hero-title" className="hero-title">
            Leverage the power of your network.
          </h1>
          <div className="hero-actions">
            {DEMO_URL ? (
              <a className="hero-button hero-button--ghost" href={DEMO_URL}>
                Demo
              </a>
            ) : null}
            <a className="hero-button hero-button--primary" href="/login">
              Sign in
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
