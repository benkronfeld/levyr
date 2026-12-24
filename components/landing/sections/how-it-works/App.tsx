const STEPS = [
  {
    number: "1",
    title: "Add a lead",
    body: "Paste a name and a company domain or LinkedIn profile URL. Levyr enriches what it can and shows the result; nothing is saved until you click Add.",
  },
  {
    number: "2",
    title: "Build the sequence",
    body: "Pick a list, choose templates or write custom steps, and preview the exact email each contact will receive. Edit any subject or body per recipient.",
  },
  {
    number: "3",
    title: "Let it run",
    body: "Levyr sends from your own mailbox inside your window, spaces messages out, and checks for replies, bounces, and opt-outs immediately before every send.",
  },
];

export default function HowItWorks() {
  return (
    <section className="how" id="how" aria-labelledby="how-title">
      <div className="how-inner">
        <div className="how-head">
          <h2 id="how-title" className="how-title">
            From a name to a follow-up in three steps.
          </h2>
          <p className="how-lede">
            Set it up once, then work from the tables and the inbox. The sending engine
            handles the clock, the gaps, and the stop rules.
          </p>
        </div>

        <ol className="how-steps">
          {STEPS.map((step) => (
            <li key={step.number} className="how-step">
              <span className="how-number" aria-hidden="true">
                {step.number}
              </span>
              <h3 className="how-step-title">{step.title}</h3>
              <p className="how-step-text">{step.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
