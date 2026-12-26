import "./landing-base.css";

import AnnouncementAndNavigation from "./sections/announcement-and-navigation/App";
import "./sections/announcement-and-navigation/style.css";
import Hero from "./sections/hero/App";
import "./sections/hero/style.css";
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
      </main>
      <div className="footer-root">
        <Footer />
      </div>
    </div>
  );
}
