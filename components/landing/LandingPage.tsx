import "./landing-base.css";

import AnnouncementAndNavigation from "./sections/announcement-and-navigation/App";
import "./sections/announcement-and-navigation/style.css";
import Hero from "./sections/hero/App";
import "./sections/hero/style.css";
import TrustedBy from "./sections/trusted-by/App";
import "./sections/trusted-by/style.css";
import Features from "./sections/features/App";
import "./sections/features/style.css";
import HowItWorks from "./sections/how-it-works/App";
import "./sections/how-it-works/style.css";
import Principles from "./sections/principles/App";
import "./sections/principles/style.css";
import Stack from "./sections/stack/App";
import "./sections/stack/style.css";
import ReadyToLaunch from "./sections/ready-to-launch/App";
import "./sections/ready-to-launch/style.css";
import Footer from "./sections/footer/App";
import "./sections/footer/style.css";

export default function LandingPage() {
  return (
    <div className="landing-root" id="top">
      <div className="announcement-and-navigation-root">
        <AnnouncementAndNavigation />
      </div>
      <main>
        <div className="hero-root">
          <Hero />
        </div>
        <div className="trusted-by-root">
          <TrustedBy />
        </div>
        <div className="features-root">
          <Features />
        </div>
        <div className="how-it-works-root">
          <HowItWorks />
        </div>
        <div className="principles-root">
          <Principles />
        </div>
        <div className="stack-root">
          <Stack />
        </div>
        <div className="ready-to-launch-root">
          <ReadyToLaunch />
        </div>
      </main>
      <div className="footer-root">
        <Footer />
      </div>
    </div>
  );
}
