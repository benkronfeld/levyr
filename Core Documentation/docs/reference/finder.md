# Finder and LinkedIn lead import (M7)

How a name and company domain become a cached, verified email with a short bio, and how a pasted LinkedIn URL prefills the Add lead / Add company forms without scraping LinkedIn. Product rules: spec §1.5 (Finder, Leads, Companies); milestone criteria: spec §1.6 M7; endpoints: spec §2.4; AI pipeline: spec §2.6.

The Finder never auto-adds a lead, never sends anything, and never fetches a LinkedIn page. Every external call is made server-side, and nothing is written by an import.

## Components

| Piece | Path | Responsibility |
|---|---|---|
| Provider interface | `lib/finder/types.ts`, `lib/finder/provider.ts` | `EmailFinderProvider` and the single vendor-selection point. |
| Generect adapter | `lib/finder/generect.ts` | `POST /api/v1/email/find/` with `Authorization: Token`; looks up by LinkedIn profile URL or first/last name + domain; maps `result`/`catch_all`; typed failures. The Hunter adapter (`hunter.ts`) is kept for a one-line revert. |
| Domain input | `lib/finder/schema.ts`, `lib/finder/domain.ts` | Zod search/add bodies; domain and name normalization. |
| Cache repository | `lib/supabase/found-emails.ts` | Case-insensitive lookup, race-safe insert, bio write. |
| Finder service | `lib/finder/service.ts` | Search/cache policy, hidden-result mapping, bio orchestration, Add to list. |
| Bio pipeline | `lib/finder/bio.ts` | Prompts, sentence splitting, three-sentence enforcement, grounding check. |
| Tavily adapter | `lib/providers/tavily.ts`, `lib/providers/tavily-format.ts` | One basic-depth search; result trimming, prompt formatting, source extraction. |
| DeepSeek adapter | `lib/ai/deepseek.ts` | AI SDK 7 `generateText` with `Output.object` (JSON) and plain text; no SDK retries. |
| HTTP adapter | `lib/providers/http.ts` | One-attempt JSON fetch with a typed `ProviderError`. |
| LinkedIn URL parser | `lib/import/linkedin.ts` | Profile vs company vs wrong-kind vs non-LinkedIn; canonical URL. |
| Page locator and snippet reader | `lib/import/profile.ts` | Exact-page match among search results; deterministic name/company/title/location from the page's own snippet. |
| Exact-page search | `lib/import/linkedin-page.ts` | The shared slug search restricted to `linkedin.com`, accepting only the exact profile page (used by import and Autofill). |
| Extraction | `lib/import/extract.ts` | Strict-JSON prompts, grounding filters, aggregator rejection. |
| Import service | `lib/import/service.ts` | URL → one exact-page Tavily search → grounded extraction with snippet fallback → Generect by LinkedIn profile URL; location from the page, one general web search only when it is absent; notices on degradation. |
| Location lookup | `lib/leads/location-service.ts` | LinkedIn-first city/state for import and Autofill, with a grounded general Tavily search as the backup. |
| Routes | `app/api/finder/**`, `app/api/leads/import/route.ts` | Owner-gated JSON. |
| UI | `app/(app)/finder/page.tsx`, `components/finder/**`, `components/import/import-url-dialog.tsx`, `components/leads/import-lead-dialog.tsx` | Finder form, result card, bio, and the highlighted-row Add-to-lists dialog (one or more lists per add); the Import lead dialog and its prefill handoff. |
| Shared copy | `lib/api/error-copy.ts` | Friendly messages for finder/import codes. |

## Finder lookup and cache

`POST /api/finder/search { full_name, domain }` normalizes the name (trim, collapse whitespace) and the domain (lowercase, strip scheme/`www.`/path/query, reject IPs and bare names), then:

1. Reads `found_emails` with a case-insensitive exact match on the table's unique key (`lower(full_name), lower(domain), provider`). A hit spends no finder credit and returns `cached: true`.
2. On a miss, calls the selected `EmailFinderProvider` and inserts the row tagged with that adapter's `name`. The provider is part of the key, so a vendor swap never reuses the other vendor's rows. The insert is best-effort: if it fails, the paid answer is still returned with `persisted: false` (the page shows the email, but Add to lists and the bio stay unavailable until a search stores it). A stored lookup returns `persisted: true`.
3. The unique index is expression-based, so an `upsert(onConflict:)` cannot target it. A concurrent insert that loses the race re-selects the winner (`23505` handling); the rare double lookup is accepted rather than adding a migration.

Only `valid` and `accept_all` are returned to the page. A row with any other status (`unknown`, `invalid`, `webmail`, `disposable`) is **stored but hidden**: the API returns `email: null, status: null, hidden: true`, and the page shows `No verified email found for this name and domain.` Hidden rows are never re-purchased and never get a bio.

The Generect adapter maps `data.result` (`valid` / `invalid` / `unknown`) and `catch_all` — a catch-all domain becomes `accept_all` — and stores a missing email as `unknown`. A not-found answer is a 200 with a null `valid_email` and costs nothing. A 400/422 surfaces as `finder_invalid_domain` (400), 401/403 as `finder_unavailable` (503), 402 (insufficient account balance) as `finder_insufficient_funds` (402), 429 as `finder_rate_limited` (429), and 5xx/network as `finder_failed` (502); a 200 whose `meta.status` is `error` is treated as unavailable. Failed calls are not cached. The Hunter adapter's 451/`claimed_email` handling remains in `hunter.ts` but is unreachable while Generect is selected.

`POST /api/finder/:id/add { list_ids }` takes one or more list ids (1–50, unique, same schema as Add lead). It re-reads the row and refuses anything not displayable (`no_verified_email`, 409). A displayed row is created with `createLead` from the full name, email, the **company's name**, and every chosen list — no invented title or LinkedIn URL (Generect returns no employer or position). The company is not the searched domain: `fetchCompanyName` (`lib/companies/site-name-service.ts`) fetches the domain's homepage once, bounded and guarded by `isSafeLogoSiteUrl`, and `extractSiteName` (`lib/companies/site-name.ts`) reads the name the page declares — `og:site_name`, then `application-name` / `apple-mobile-web-app-title`, then the title's brand segment (the title segment the domain contains wins, so "Home | Atano" on `getatano.com` gives "Atano"); a placeholder or bot-check title yields nothing. When the name cannot be read the company stays empty rather than repeating the domain. A duplicate email returns the existing `duplicate_email` (409). This is the **only** write path in the Finder, and it runs only on the explicit click. When the lookup already has a cached bio, it is copied onto the new lead (best-effort, never failing the add) so the lead's profile card opens with it.

## Three-sentence bio

`POST /api/finder/:id/bio` returns the cached bio, or generates one:

1. If a displayable row already has a bio, return it with `bio_sources`.
2. If Tavily or DeepSeek is not configured, return `{ bio: null, sources: [] }`.
3. Run exactly one basic-depth Tavily search (`"<full name>" <domain>`, five results, trimmed to ~6k characters).
4. Ask DeepSeek for exactly three plain-text sentences — current role/company, background, something notable — grounded only in those results.
5. Post-process (`lib/finder/bio.ts`): strip markdown/bullets/labels/quotes, protect common abbreviations, split sentences, drop a sentence that shares fewer than two content tokens with the search corpus, dedupe, keep the first three. Fewer than three → `null`.
6. Cache only successes on the row (`bio`, `bio_sources`, `bio_generated_at`). The write is best-effort: a failed cache update logs and still returns the generated bio.

Any Tavily/DeepSeek failure, an empty search, or an ungrounded result returns `{ bio: null }` and leaves the email result untouched. **Failures are not cached**, so a later view may retry once; the UI calls the endpoint once per displayed result and never loops. A hidden row short-circuits before any network call.

## LinkedIn lead import

The dialog takes one profile URL and calls its route; it saves nothing.

1. **URL classification** (`parseLinkedInUrl`) accepts `linkedin.com` and country subdomains and `/in/<slug>` as a profile; a `/company/<slug>` URL is rejected as the wrong kind, and the dialog stays open with the message. A non-LinkedIn host (including `evil-linkedin.com`) → `400 not_linkedin_url`; a company URL → `400 wrong_url_kind`. The LinkedIn page itself is never requested.
2. **One Tavily search for the exact page.** The query is the profile's slug with `include_domains: ["linkedin.com"]` (ten results, basic depth). Only a result whose URL is that same page is accepted (a locale subdomain or a `/ar`-style path suffix still matches; the shallowest path wins). Namesakes with the same name are discarded, so an import can never prefill the wrong person. No exact page in the results → `import_no_results` (422); the dialog stays open.
3. **Extraction, with a deterministic floor.** `lib/import/profile.ts` reads the exact page's own title and content: the `# Name` heading or the title's first segment, then the person's **main current role** from the experience list, and the profile's `Location:` line as city/state (a trailing country is dropped; a metro area such as "Greater Boston" is kept as written). The newest current entry is not automatically the main role — a recently added advisor or board seat can sit above the real job — so the reader scores every current entry against the profile's own headline and About text (naming its company or title earns the most), prefers the longer-held role, and penalizes advisor/board/consultant/investor/mentor titles the profile does not name. A headline that names a company absent from the experience list wins when every listed current role is a side role. With no current entry it uses the headline split on the last ` at ` or an unambiguous `Title, Company` before falling back to the most recent entry. When DeepSeek is configured it also runs the grounded JSON extraction (`generateText({ output: Output.object({ schema }) })`, `maxRetries: 0`, 20 s timeout, all-nullable fields) over **this single page only**; its prompt applies the same main-role rule, and its grounded values take precedence, with the snippet filling anything the model leaves null. A missing key, a rejected key, a timeout, or an unreadable answer logs the failure and uses the snippet — an import does not fail because the model is unavailable.
4. **Grounding filter** (model path): values are normalized (lowercase, accents/punctuation stripped, whitespace collapsed). Names must appear as a whole phrase; company/title need every meaningful token present; the employer domain must appear in the page and must not be a social, news, review, or aggregator domain (`linkedin.com`, Crunchbase, Wikipedia, Glassdoor, Indeed, …). Ungrounded fields become null.
5. **Lead email only**: Generect runs with the profile's LinkedIn URL — the most precise identifier it accepts — which the adapter builds from the parsed slug. (Finder search uses Generect's other mode: first and last name + company domain.) Generect returns no employer or position, so the snippet/model extraction is the only source for those fields. A `valid`/`accept_all` answer prefills the email and shows its status. A hidden answer returns no email with notice `email_not_found`; a not-found answer (200 with a null `valid_email`) is also `email_not_found`; any other provider failure returns no email with `email_lookup_failed`. In every one of those cases the Add lead form still opens with the extracted fields and a one-line note beside Email. Since 2026-11-23 the email is optional, so the lead can be saved without one (for example, to reach the contact on LinkedIn).
6. **Location.** The profile's location line is the primary source and needs no extra call. When the page states no location (or the model leaves it null), `findWebLocation` runs one general Tavily search (name plus company, or a non-personal email domain) and one grounded extraction; an ungrounded or failed backup leaves location blank. Autofill uses the same service: a lead with a LinkedIn URL asks the exact profile page first and only falls back to the general search when that page states no location.
7. **Handoff**: the import dialog closes and the Add lead form opens with the extracted fields, every field editable, the current list preselected. Nothing enters Leads until **Add** is clicked; the form uses the existing `leadCreateSchema`, and a profile imported without a verified email saves with a null email.

### Degradation matrix

| Failure | Finder search | Bio | Import lead |
|---|---|---|---|
| Missing Generect token / 401 / 403 | 503 `finder_unavailable` | — | 200, notice `email_lookup_failed` |
| Generect 400/422 (bad name or domain) | 400 `finder_invalid_domain` | — | 200, notice `email_lookup_failed` |
| Generect 402 (no balance) | 402 `finder_insufficient_funds` | — | 200, notice `email_lookup_failed` |
| Generect 429 | 429 `finder_rate_limited` | — | 200, notice `email_lookup_failed` |
| Generect no email (200, null `valid_email`) | — | — | 200, notice `email_not_found` |
| Generect 5xx / timeout / `meta` error | 502 `finder_failed` | — | 200, notice `email_lookup_failed` |
| Tavily missing / failed / 429 / 432–434 | — | 200 `bio: null` | 502 `import_unavailable` |
| Tavily empty results or no exact page | — | 200 `bio: null` | 422 `import_no_results` |
| Location web backup fails or is ungrounded | — | — | 200, location blank |
| DeepSeek missing / 401 / timeout / malformed | — | 200 `bio: null` | 200, snippet extraction |
| Nothing extractable | — | 200 `bio: null` | 422 `import_no_results` |
| Non-LinkedIn / wrong kind | — | — | 400, dialog stays open |

### Cost controls

- One exact-page Tavily search per import; one DeepSeek call only when the model is configured (and never retried); one Tavily search and one DeepSeek call per first-time bio, plus one condense rewrite only when the grounded answer is over the length limit.
- One finder call per Finder cache miss and per lead import. A name+domain cache hit is used only when the lookup has **no** LinkedIn profile URL: a cached row for a common name (Sway, Blue, Tiger) can belong to a namesake at a different company, so a profile-URL lookup always calls the provider and writes no cache row.
- Ten Tavily results for an import (the exact page can sit a few places down), each snippet capped by the prompt budget; five for the bio.
- No SDK retries (`maxRetries: 0`) and no retry loop in the HTTP adapter, so a failed paid call is never silently repeated; the user decides whether to try again.
- Import buttons and Submit buttons disable while pending.

### Common company names

Several unrelated companies can share a name, so a domain is never accepted merely because it contains the company's word:

- A Finder search uses the domain the user typed, so it is not affected.
- `POST /api/autofill` accepts a lead's `company_domain` only when one search result contains the domain, the person's full name, and one of the known employer names; a company's website only when one result names the company and the host, plus the known or newly grounded location when one exists. A one-word company name with no location stays "Not found" rather than taking a namesake's site. The same result must supply the LinkedIn profile URL, the person's name, and an employer.
- Import lead reads the domain from the pasted profile page only, and the email still comes from the profile URL.

The prompts state the same rule: when the results mix several companies with that name and nothing ties one to this record, return null instead of guessing.

## Hunter Finder status spot-check (M7, historical)

Ten lookups were run against existing People records on 2026-11-19 with Hunter: five by name + work-email domain and five by name + company. The vendor is now Generect (2026-11-20), and an equivalent spot-check has not been run against Generect yet, so these figures describe Hunter only.

| Result | Count |
|---|---|
| `valid` | 4 |
| `accept_all` | 2 |
| No email returned | 4 |

**Verifier decision:** no separate Verifier call. Hunter's Email Finder already runs verification and returns `verification.status` with every found email; Generect likewise returns only validated emails (`result` + `catch_all`). Anything other than `valid`/`accept_all` is hidden, so an extra paid verification step would add cost without changing what is shown. The provider interface keeps a future Verifier swap cheap.

## Operational notes

- No migration: `found_emails` and its owner-only, SELECT-only RLS already existed. Writes use `supabaseAdmin()`.
- Env: `GENERECT_API_KEY`, `TAVILY_API_KEY`, `DEEPSEEK_API_KEY`, `DEEPSEEK_MODEL` (confirmed model `deepseek-flash`). `HUNTER_API_KEY` is read only if the Hunter adapter is selected in `lib/finder/provider.ts`. Tavily is optional for the bio (it degrades) but required for an import (`import_unavailable` without it); DeepSeek is optional for an import (the snippet parser runs instead) and required only for the bio.
- AI SDK 7 (`ai` + `@ai-sdk/deepseek`) is ESM-only and requires Node ≥ 22, both locally and on Vercel.
- Import and bio routes set `maxDuration = 60`; outbound timeouts are 12 s (Tavily), 15 s (finder), and 20 s (DeepSeek).
- `found_emails` is a cache, not a lead source: nothing in the Finder creates a lead except Add to list.
- The import route writes no lead; it may cache a `found_emails` row when a name and domain are both known. It calls no Gmail code and never fetches a LinkedIn URL. Import tests mock Tavily, DeepSeek, and the email lookup, so no external host is contacted.
