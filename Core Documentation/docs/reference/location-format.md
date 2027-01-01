# Location format (M23)

> **Purpose:** How generated Location values are formatted.
>
> **Scope:** `lib/location/`, where it is applied, and the backfill script. The rules are spec §1.5 (Location format).

## Rules

| Place | Stored as |
|---|---|
| US city | `Boston, MA` |
| US, state only | `California` |
| Outside the US, city | `Toronto, Canada` |
| Outside the US, country only | `Canada` |
| Metro area | `New York City Metropolitan Area` |
| Other area | `San Francisco Bay Area`, `Greater Boston Area` |

- Middle parts (county, province) and zip codes are dropped. A country is never abbreviated, and `United States` never appears, so a lone `United States` becomes blank.
- Ambiguous or unparseable input stays as written (`CA`, `Georgia`, `Remote`, `London, England`, a city alone). Nothing is invented.
- `Atlanta, Georgia` is `Atlanta, GA`; large Georgian cities (`Tbilisi, Georgia`) stay as written.
- A two-letter US code follows the US meaning (`Toronto, CA` is left as California).

## A city on its own

A location is never just a city (Ben, 2026-12-30). A state or country on its own is fine. `completeLocation()` (`lib/location/complete.ts`) asks Levyr Surge 1.0 for the state or country, using the company or person as context, and keeps the city as written. `___ Metropolitan Area` and `___ Area` are formats of their own and are kept.

- **Generated values:** if the model cannot place the city, the location is left blank.
- **Typed, imported and edited values** are completed too, in the repository functions (`createLead`, `updateLead`, `createCompany`, `updateCompany`). Anything else stays as typed, and so does a city the model cannot place.
- **Demo:** generated paths are the same; typed values go through `POST /api/demo/location`, charged to the visitor's credit (25 cities at most per CSV import).

## Code

- `lib/location/format.ts`: `formatLocation()` and `describeLocation()` (also says whether the input was recognized). Pure and idempotent. Names are in `places.ts`.
- It runs **after** grounding, because grounding matches the words in the search results.
- The full formatter is **not** in schemas or repositories, which also carry typed and CSV values. A new generated path has to call it itself.

| Path | Where |
|---|---|
| Find contact | `lib/leads/add-service.ts` |
| Company build, Find company | `lib/companies/enrich.ts`, `lib/companies/research.ts` |
| Autofill | `lib/autofill/service.ts` |
| Demo Find contact | `lib/demo/find-service.ts` |

The finder adapters return locations unformatted, with the country; every consumer formats them. `groundWebsite` (`lib/autofill/prompts.ts`) matches a saved location on its city only, so a result saying `London, UK` still supports `London, United Kingdom`.

## Backfill

```bash
node scripts/normalize-locations.mjs          # dry run
node scripts/normalize-locations.mjs --cities=cities.json  # save city proposals to review
node scripts/normalize-locations.mjs --apply  # writes
```

It lists every change and every unrecognized value for leads and companies, and updates a row only if its location is unchanged since it was read. It cannot tell typed values from generated ones: read the list, and get Ben's approval, before `--apply`.
