const STACK = [
  { label: "App", value: "Next.js 16, React 19, Tailwind v4" },
  { label: "Data & scheduling", value: "Supabase Postgres, Auth, pg_cron" },
  { label: "Email", value: "Gmail API over OAuth 2.0" },
  { label: "Enrichment", value: "DeepSeek, Tavily, Generect" },
  { label: "Hosting", value: "Vercel, or anywhere Next.js runs" },
];

export default function Stack() {
  return (
    <section className="stack" id="stack" aria-labelledby="stack-title">
      <div className="stack-inner">
        <div className="stack-copy">
          <h2 id="stack-title" className="stack-title">
            Open source. Your accounts. Your inbox.
          </h2>
          <p className="stack-lede">
            Levyr runs on Next.js and Supabase with no subscription in the middle. You
            bring the Gmail OAuth client, the database, and whichever API keys you want.
            The code, schema, and migrations are all there to run and change.
          </p>
        </div>

        <dl className="stack-list">
          {STACK.map((row) => (
            <div key={row.label} className="stack-row">
              <dt className="stack-label">{row.label}</dt>
              <dd className="stack-value">{row.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
