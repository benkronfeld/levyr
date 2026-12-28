# Lead enrichment (Add lead) and LinkedIn import (M7)

How **Add lead** turns a name plus one identifier into a complete person record without scraping LinkedIn, and how **Add company** fills its own columns. Product rules: spec §1.5 (Leads, Companies, Lead enrichment); milestone criteria: spec §1.6 M7; endpoints: spec §2.4; AI pipeline: spec §2.6.

There is no manual lead form, Finder page, or Find email dialog. The People page's **Add lead** takes a full name and one identifier — a company domain or a LinkedIn profile URL — enriches the remaining fields server-side, and creates the lead in the open list. The Companies page's **Add company** takes a name and website and fills location and size the same way. Existing records are edited through the profile card or inline cells. Nothing is sent or auto-added; the explicit Add click is the only write. A LinkedIn page is never fetched.

## Components

| Piece | Path | Responsibility |
|---|---|---|
| Identifier parsing | `lib/leads/auto-create.ts` | `leadAutoCreateSchema` (name + identifier + lists) and `classifyIdentifier` (LinkedIn profile URL vs company domain vs invalid). |
| Add lead service | `lib/leads/add-service.ts` | The full enrichment pipeline for both identifier kinds, ending in one `createLead`. |
| Add company service | `lib/companies/add-service.ts` | One grounded Tavily/DeepSeek search for location and size, then `createCompany`. |
| Provider interface | `lib/finder/types.ts`, `lib/finder/provider.ts` | `EmailFinderProvider` and the single vendor-selection point. |
| won.dev adapter | `lib/finder/wondev.ts`, `wondev-api.ts` | Person enrichment by LinkedIn profile URL or first/last name + domain: verified email plus title, employer, location and LinkedIn page. Waits and re-asks while `processing`; records the charged cost. The Hunter adapter (`hunter.ts`) is kept for a one-line revert. |
| Finder service | `lib/finder/service.ts` | Cached email lookup (`lookupEmailCached`), displayable-status rule, best-effort cache writes. |
| Domain helpers | `lib/finder/domain.ts` | Domain and name normalization. |
| Cache repository | `lib/supabase/found-emails.ts` | Case-insensitive lookup and race-safe insert. |
| Tavily adapter | `lib/providers/tavily.ts`, `lib/providers/tavily-format.ts` | One basic-depth search; result trimming, prompt formatting, corpus building. |
| DeepSeek adapter | `lib/ai/deepseek.ts` | AI SDK 7 `generateText` with `Output.object` (JSON) and plain text; no SDK retries. |
| HTTP adapter | `lib/providers/http.ts` | One-attempt JSON fetch with a typed `ProviderError`. |
| LinkedIn URL parser | `lib/import/linkedin.ts` | Profile vs company vs wrong-kind vs non-LinkedIn; canonical URL. |
| Exact-page locator and snippet reader | `lib/import/profile.ts` | Exact-page match; deterministic name/company/title/location from the page's own snippet; sparse-title handling. |
| Profile discovery | `lib/import/profile-search.ts` | Pure selection of a `/in/` result that names the person and a known employer. |
| Exact-page search and discovery | `lib/import/linkedin-page.ts` | Slug search restricted to `linkedin.com`; the general name + employer + "linkedin profile" discovery search. |
| Extraction | `lib/import/extract.ts` | Strict-JSON prompts and grounding filters for a LinkedIn page. |
| Import service | `lib/import/service.ts` | URL → exact-page Tavily search → grounded extraction with snippet floor → finder by profile URL, then name and domain; location backup. |
| Location lookup | `lib/leads/location-service.ts` | LinkedIn-first city/state for import and Autofill. |
| Routes | `app/api/leads/route.ts` (POST), `app/api/companies/route.ts` (POST) | Owner-gated enriched create; no Finder or import routes remain. |
| UI | `components/leads/add-lead-dialog.tsx`, `components/companies/add-company-dialog.tsx` | The two-field create dialogs; pending status while enrichment runs. |
| Shared copy | `lib/api/error-copy.ts` | Friendly messages for the remaining error codes. |

## Add lead

`POST /api/leads { full_name, identifier, list_ids }` validates the body, classifies the identifier, and enriches before the single create write. The identifier is trimmed; a `linkedin.com` host must be a `/in/<slug>` profile URL, and anything else is normalized as a company domain (scheme, `www.`, path, and query stripped; IPs and bare names rejected).

### Company domain

1. The domain's own site supplies the company name: `fetchCompanyName` fetches the homepage once (bounded, 3 s) and `extractSiteName` reads `og:site_name`, then `application-name` / `apple-mobile-web-app-title`, then the title's brand segment. A title segment containing role words is not treated as a company; placeholder or bot-check titles yield nothing. When the site cannot be read the company may still come from the grounded search.
2. One Tavily search runs on `"<full name>" <domain>` (six results, trimmed). When Tavily and DeepSeek are configured, a grounded JSON extraction fills company, job title, location, and the person's LinkedIn profile URL. `groundLeadExtraction` requires every value to appear in the results; the LinkedIn URL is accepted only when one result contains the profile URL phrase, the person's name, and a known employer name (`groundLinkedInUrl`).
3. When no LinkedIn URL surfaced, one general search on `"<full name>" <company> linkedin profile` (ten results) runs; `selectLinkedInProfileUrl` accepts only a `/in/<slug>` result that names the person and a known employer in the **same** result. A namesake's profile is never chosen.
4. The discovered profile's exact page refines company, title, and location through `importLeadFromLinkedIn`; a failed or sparse refinement keeps the grounded general-search fields. The profile URL is stored either way.
5. When location is still empty, one location-focused search runs (`"<full name>" <company> location`) and the same grounded extraction reads it. The prompt requires the current work or living city/state, not a birthplace.
6. won.dev (`lib/finder/wondev.ts`, `POST /enrich/people/find`) is asked by name and domain, or by the LinkedIn profile link; one answer carries the verified work email, title, employer, location and LinkedIn page, and what it states wins over the web read. An answer still `processing` is asked for again within the request's time. Only `valid`/`accept_all` (won.dev `verified`/`risky`) is used.

### LinkedIn profile URL

1. `parseLinkedInUrl` accepts `linkedin.com` and country subdomains with `/in/<slug>`; a `/company/` URL or a non-LinkedIn host is rejected with an inline field error.
2. One Tavily search for the exact page runs by the slug restricted to `linkedin.com` (ten results); only the exact pasted page is accepted. The page is never fetched.
3. The deterministic snippet reader (`lib/import/profile.ts`) reads name, main current role, and location, preferring the role the headline/About text names over a newer advisor or board seat. A grounded DeepSeek extraction refines the same fields when configured; a model failure degrades to the snippet. A sparse title ("Name - Company | LinkedIn") is read as the employer, not a job title.
4. The finder runs with the profile URL, then by name and domain. A hidden or missing answer leaves the email blank; the lead can still be saved without one.
5. **Recovery when LinkedIn does not index the slug:** one general search for `"<full name>" linkedin profile` looks for the exact pasted URL among the results. When found, its public snippet and a grounded model read fill the fields, and a location-focused search fills a missing city. When neither the exact page nor a verified email can be found, the add returns `422 import_no_results` instead of saving a name-only record.
6. The located profile (or recovered page) and the finder email are joined into one create; nothing is saved until then.

### Grounding and timing

- Every AI value must appear in the search results that produced it; an unsupported value becomes null. Common names and companies (Sway, Blue, Tiger) are disambiguated by the same-result evidence described above.
- All enrichment finishes before the single `createLead` call, so a provider failure cannot leave a half-created lead. The enriched values pass through `leadCreateSchema`; an invalid finder address is dropped (email null) rather than failing the add.
- The route is owner-gated, uses the service-role client for the write, and sets `maxDuration = 60`.

## Add company

`POST /api/companies { name, website, list_id }` normalizes the website and runs one Tavily search on `"<name>" <host>`. A grounded DeepSeek extraction fills location and size — `groundLocation` requires the words to appear, and `groundSize` requires every number in the band (for example both `51` and `200`) to appear. The supplied website is authoritative; the discovered logo is resolved by `createCompany`. A missing key or failed provider leaves location/size null and still creates the company.

## Email cache

`found_emails` is checked for a name+domain lookup and every result is stored regardless of status (best-effort). A lookup with a LinkedIn handle never uses the name+domain cache and writes no cache row, because a cached row for a common name can belong to a namesake at another company. Only `valid` / `accept_all` addresses are used; hidden statuses are stored but ignored. A failed cache write never discards a paid answer.

## Degradation matrix

| Failure | Add lead (domain) | Add lead (LinkedIn URL) |
|---|---|---|
| won.dev missing / 401 / 403 | lead created, email blank | lead created, email blank |
| won.dev 402 / 429 / 5xx | lead created, email blank | lead created, email blank |
| won.dev no email (200, null) | lead created, email blank | lead created, email blank |
| Tavily missing / failed | lead created with site company and blank AI fields | exact-page search fails; recovery search also fails; `502 import_unavailable` |
| Tavily empty results / page not found | lead created with site company | recovery search runs; if no page and no email, `422 import_no_results` |
| DeepSeek missing / 401 / timeout | lead created with site company, other AI fields blank | snippet extraction is used |
| Location search fails or is ungrounded | location blank | location blank |
| Non-LinkedIn or wrong-kind URL | — | `400`, dialog stays open |

## Cost controls

- One Tavily search per domain add, plus one LinkedIn-profile discovery search only when no profile surfaced, plus one location-focused search only when the city is still missing. A direct LinkedIn URL normally uses one exact-page search, plus one recovery search only when the slug is not indexed, plus one location search only when the city is missing.
- One DeepSeek call per search that supplies fields; a model failure is not retried.
- One finder call per add in the common case; a handle lookup and a name+domain fallback can both run when the first returns no address.
- No SDK retries (`maxRetries: 0`) and no retry loop in the HTTP adapter, so a failed paid call is never silently repeated; the user decides whether to try again.
- Submit buttons disable while pending, and the dialog cannot be closed mid-request, because the server cannot cancel the enrichment.

## Common company names

Several unrelated companies can share a name, so a domain is never accepted merely because it contains the company's word:

- A person's LinkedIn profile URL is accepted only when one result contains the profile URL, the person's name, and a known employer. The profile discovery search uses the same rule.
- `POST /api/autofill` accepts a lead's `company_domain` only when one search result contains the domain, the person's full name, and one of the known employer names; a company's website only when one result names the company and the host, plus the known or newly grounded location when one exists. A one-word company name with no location stays "Not found" rather than taking a namesake's site.
- The prompts state the same rule: when the results mix several companies with that name and nothing ties one to this record, return null instead of guessing.

## Hunter Finder status spot-check (M7, historical)

Ten lookups were run against existing People records on 2026-11-19 with Hunter: five by name + work-email domain and five by name + company. The vendor is now won.dev (2026-12-27). Five real lookups that day returned an email for four (all `risky`, catch-all domains); the full spot-check has not been re-run, so these figures describe Hunter only.

| Result | Count |
|---|---|
| `valid` | 4 |
| `accept_all` | 2 |
| No email returned | 4 |

**Verifier decision:** no separate Verifier call. Hunter's Email Finder already runs verification and returns `verification.status` with every found email; won.dev likewise returns only checked emails (`verified` or `risky`). Anything other than `valid`/`accept_all` is ignored, so an extra paid verification step would add cost without changing the record. The provider interface keeps a future Verifier swap cheap.

## Operational notes

- No migration: `found_emails` and its owner-only, SELECT-only RLS already existed. Writes use `supabaseAdmin()`.
- Env: `WONDEV_API_KEY`, `TAVILY_API_KEY`, `DEEPSEEK_API_KEY`, `DEEPSEEK_MODEL` (confirmed model `deepseek-flash`). `HUNTER_API_KEY` is read only if the Hunter adapter is selected in `lib/finder/provider.ts`. Tavily is required for a LinkedIn URL import (the exact-page search); a domain add still creates the lead without it.
- AI SDK 7 (`ai` + `@ai-sdk/deepseek`) is ESM-only and requires Node ≥ 22, both locally and on Vercel.
- The create routes set `maxDuration = 60`; outbound timeouts are 12 s (Tavily), 15 s (finder), and 20 s (DeepSeek).
- `found_emails` is a cache, not a lead source. The only lead writes are the explicit Add lead and CSV import paths; the add service calls no Gmail code and never fetches a LinkedIn URL.

## Speed and completeness (2026-12-27)

Where this section differs from the ones above, it is the current behaviour.

- **Email first.** A domain add asks the finder before any research finishes. The profile import asks again only when the domain had none, and a differently spelled profile name is tried last.
- **Names.** `splitFullName` drops titles, nicknames and credentials, sends a middle name as `middle_name`, and keeps surname particles ("van der Berg").
- **Cache.** Only a found address is cached and reused. An older cached miss is asked again and replaced.
- **Company record.** `lib/finder/wondev-company.ts` reads name, size, headquarters, industry and LinkedIn page for an exact domain or company page (`POST /enrich/companies/find`). A record for another domain is refused. The web read and, for what is still blank, the LinkedIn and second searches fill the rest. won.dev refuses social-network domains (tiktok.com), so people there get no finder email by domain.
- **Side by side.** Company facts, company bio and logo run together; a new person's bio is written while the company is built (`lib/leads/person-bio.ts`).
- **Add company** keeps only what was typed and finds the logo and bio.
- **LinkedIn to email.** The profile link is never sent to the finder. The employer's LinkedIn company page gives its domain (`lib/leads/employer-domain.ts`), and the email is asked by name and domain (`lib/leads/employer-email.ts`). Two same-named pages choose neither, and the company's website is used instead.
