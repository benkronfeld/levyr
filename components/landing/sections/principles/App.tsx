const RULES = [
  {
    title: "Never double-send",
    body: "An ambiguous send is reconciled against Gmail before anything is retried.",
  },
  {
    title: "Stop on reply, bounce, or opt-out",
    body: "Suppression is checked again immediately before every send.",
  },
  {
    title: "No silent additions",
    body: "Nothing enters your leads without an explicit click.",
  },
  {
    title: "Replies are the metric",
    body: "Opens are a soft signal. Replies decide what worked.",
  },
];

export default function Principles() {
  return (
    <section className="principles" aria-labelledby="principles-title">
      <div className="principles-inner">
        <div className="principles-panel">
          <div className="principles-copy">
            <h2 id="principles-title" className="principles-title">
              It won&rsquo;t email someone twice.
            </h2>
            <p className="principles-lede">
              Levyr is built around a few rules that don&rsquo;t bend, even when the
              queue is full and a retry is due. They are enforced in the sending engine,
              not left to a checklist.
            </p>
          </div>

          <ul className="principles-rules">
            {RULES.map((rule) => (
              <li key={rule.title} className="rule">
                <h3 className="rule-title">{rule.title}</h3>
                <p className="rule-text">{rule.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
