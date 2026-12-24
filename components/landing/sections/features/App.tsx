import { InboxIcon, LayersIcon, SearchIcon, SendIcon } from "lucide-react";

const FEATURES = [
  {
    icon: SearchIcon,
    title: "Find the address",
    body: "Give Levyr a full name and a company domain or LinkedIn profile URL. It fills in the work email, title, company, and location, then caches the lookup so repeat searches cost nothing.",
    detail: "The finder vendor sits behind a swappable interface.",
  },
  {
    icon: LayersIcon,
    title: "Sort the list",
    body: "Folders, lists, companies, and tags, with live search, drag-to-reorder rows, CSV import, and an Autofill action that only writes into empty fields.",
    detail: "People and Companies stay separate.",
  },
  {
    icon: SendIcon,
    title: "Send the sequence",
    body: "Write templates with personalization attributes, preview every recipient’s email, then schedule around your send window, send days, and daily cap.",
    detail: "Sends from your own Gmail mailbox.",
  },
  {
    icon: InboxIcon,
    title: "Read the room",
    body: "Replies, bounces, and opt-outs stop the sequence automatically and are tracked per contact. Replies are the real metric; opens are a soft signal.",
    detail: "Inbox and Engagement in one place.",
  },
] as const;

export default function Features() {
  return (
    <section className="features" id="inside" aria-labelledby="features-title">
      <div className="features-inner">
        <div className="features-intro">
          <h2 id="features-title" className="features-title">
            Four jobs, one quiet tool.
          </h2>
          <p className="features-lede">
            Levyr covers the work of a stack of outreach subscriptions in one private
            app. No dashboard to keep up with &mdash; just leads, sequences, and what came
            back.
          </p>
        </div>

        <ul className="features-list">
          {FEATURES.map(({ icon: Icon, title, body, detail }) => (
            <li key={title} className="feature">
              <div className="feature-icon" aria-hidden="true">
                <Icon size={22} strokeWidth={1.6} />
              </div>
              <div className="feature-body">
                <h3 className="feature-title">{title}</h3>
                <p className="feature-text">{body}</p>
                <p className="feature-detail">{detail}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
