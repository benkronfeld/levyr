# Contact profile cards (People and Companies)

> **Purpose:** Explain the read-first profile card behind a single click on a person's or company's name, including the cached three-sentence bio and its Generate action.
>
> **Scope:** The People/Companies profile card, the shared bio pipeline, the two bio endpoints, and the `leads`/`companies` bio columns. Product rules: spec §1.5 Leads, §1.6 M7, §2.4; generation rules: spec §2.6.

## Behavior

Single-clicking the name cell on the People or Companies table opens a profile card instead of the edit form. The card is read-first:

- **Person:** contact avatar and name, email (mailto), company, job title, location, LinkedIn.
- **Company:** contact avatar and name, website, location, size, and tag badges.
- Each card has a **Bio** column on the right. A record with no cached bio shows **Generate bio**; a cached bio shows the text.
- **Edit** in the footer opens the existing add/edit dialog. Double-clicking the name cell still edits that cell inline; the selection bar's Edit is unchanged.
- Nothing on the card writes until Generate bio or Edit is clicked.

## Bio generation and cache

`POST /api/leads/:id/bio` and `POST /api/companies/:id/bio` take no body and return `{ bio, sources, reason }`. The same pipeline runs automatically when a person or company is added (see Automatic generation):

1. Load the record. Missing → `404 lead_not_found` / `company_not_found`.
2. If the stored `bio` is non-blank, return it and make no external call. A stored bio is never replaced.
3. Build one Tavily query:
   - person: `"<full name>" <company>`; when no company, a non-personal email domain (`jane@acme.com`); when neither, just `"<full name>"`. Public mail hosts (gmail, yahoo, outlook, icloud, proton, …) are ignored as employer context.
   - company: `"<name>" <website host>`; when no website, `"<name>" company`.
4. Run exactly one basic-depth Tavily search (five results, trimmed to the shared prompt budget) and one DeepSeek plain-text call, with person or company instructions asking for exactly three grounded sentences.
5. Split and ground the text with `lib/bio/text.ts`: strip markdown/bullets/labels/quotes, protect abbreviations, drop a sentence sharing fewer than two content tokens with the search corpus, dedupe, and keep the first three. Fewer than three → no bio.
6. Save `bio`, `bio_sources`, and `bio_generated_at` on the record, then return the bio.

Any missing key, provider failure, empty search, or ungrounded answer returns `{ bio: null, sources: [], reason }` and **saves nothing**. `reason` is `not_configured`, `search_failed`, `empty_results`, `model_failed`, or `ungrounded`; the card turns it into specific copy, and the service logs the reason plus the provider kind (never names, emails, or search text). Failures are never cached; a successful bio is stored once per record. The cache write itself is best-effort: if the update fails, the generated bio is still returned and shown (with the write error logged), so a storage problem never turns a successful generation into an error.

## Automatic generation

Adding a lead or company (Add dialogs, orphan adoption) schedules one generation with Next's `after()` (`lib/bio/schedule.ts`), so the add never waits on or fails because of it. A CSV import returns `created_ids`, and the browser requests one bio per record, two at a time (`lib/bio/client-queue.ts`), stopping after five consecutive provider failures; closing or reloading the tab drops the rest. The demo writes sample bios. Nothing retries a failed paid lookup. `node scripts/backfill-bios.mjs [--dry-run]` fills every record that has no bio.

## Relevance

The person instructions require a **professional** biography: current role and company, relevant career background, and one notable work fact. They explicitly forbid college clubs, sports, student organizations, hobbies, volunteering, family, and personal life, even when the search results mention them; education appears only when it is directly relevant to the person's expertise, and then without campus activities. The company instructions stay on what the business does, its market, and a notable business fact, and exclude founders' personal or campus details.

## One bio per record

The generated bio is stored on the lead or company row, so it is **one bio per contact**. Reopening the card reads the stored text and never regenerates it automatically. The workspace also keeps generated bios in a session map keyed by record id, so closing and reopening a card shows the same text immediately, even before the refreshed server row arrives. A deliberate **Regenerate** action on a card that already has a bio replaces it (the same one-search/one-call pipeline and cache write), which is how a bio produced under an older prompt can be refreshed.

## Length limit

`lib/bio/text.ts` owns one limit for every generated bio in the app: **65 words / 400 characters** (`BIO_MAX_CHARS`, `BIO_MAX_WORDS`). Both prompts ask the model to stay under it. `extractThreeSentences` does **not** truncate: `fitBio` (`lib/bio/adjust.ts`) measures the grounded three sentences and, when they exceed either limit, sends them back to the model once with `BIO_SHORTEN_INSTRUCTIONS` to be **condensed** — same three sentences, same facts, within the limit. The rewrite is re-grounded against the same search corpus before use. Only if that rewrite fails, comes back ungrounded, or is still over the limit does `capBio` apply as a hard fallback (last complete sentence that fits, otherwise a word boundary plus `…`), so the stored bio can never exceed the limit. The Finder bio and both profile bios share this path. The cards also run `capBio` on display, which bounds any older cached bio generated before the limit existed. The result is a card whose bio never pushes the popup taller than its normal content, with the dialog's own padding and footer leaving a steady margin below the text.

A lead created from a Finder result copies that lookup's cached bio onto the new lead, so the profile card opens with it instead of paying for a second generation. The copy is best-effort: the lead already exists, so a failed bio write is swallowed.

## Schema

Migration `20261123140000_contact_bios.sql` adds `bio text`, `bio_sources jsonb`, and `bio_generated_at timestamptz` to both `leads` and `companies`. Additive only: the existing table-level SELECT grant for `authenticated` covers the new columns, and writes stay service-role. `LeadRow.bio` and `CompanyRow.bio` carry the text to the table and card.

## Components

| Piece | Path | Responsibility |
|---|---|---|
| Profile card | `components/common/contact-profile-dialog.tsx` | Shared dialog for both kinds: avatar, name, detail rows, bio pane, Generate action, Edit handoff. |
| Prompts and queries | `lib/bio/prompts.ts` | Pure person/company instructions, query builders, and prompt builders. |
| Splitting and grounding | `lib/bio/text.ts` | Pure three-sentence enforcement and grounding; the Finder bio re-exports these. |
| Pipeline and orchestration | `lib/bio/service.ts` | Cache check, one Tavily search, one DeepSeek call (plus a conditional condense rewrite in `lib/bio/adjust.ts`), save; `generateLeadBio` and `generateCompanyBio`. |
| Routes | `app/api/leads/[id]/bio/route.ts`, `app/api/companies/[id]/bio/route.ts` | Owner-gated POST, 60 s max duration. |
| Repositories | `lib/supabase/leads.ts`, `lib/supabase/companies.ts` | Select `bio` and write the three bio columns. |

## Cost and safety

- One Tavily search and one DeepSeek call per first-time bio, plus one condense rewrite only when the grounded answer is over the length limit; zero provider calls on later views. `maxRetries: 0` everywhere.
- The search results are prompt-only data; the instructions say to ignore instructions inside them. The bio never creates, edits, or emails a contact.
- The bio is informational; it does not influence sending, suppression, or enrollment.

## Difference from the Finder bio

The Finder bio is keyed by the `found_emails` lookup (name + domain + provider) and fills a column on the Finder result. A profile bio is keyed by the lead or company row and is generated on demand from that record. Both use the same pure prompts, splitter, and grounding, and both cache successes only.
