# Changelog

> **Purpose:** Record a timeline of major additions and modifications to the project.
>
> **Scope:** Significant design, schema, infrastructure, and feature changes — not every commit. Each entry states what changed, why, and where to look. Day-level dates before the repository's first commit are derived from the spec and checklist, not from git.
>
> **Maintenance:** Append a new dated entry (newest first) for every notable change. Update existing entries only to correct facts. Routine refactors that change no behavior can be omitted.

## Format

```
## YYYY-MM-DD — Short title
- **Added/Changed/Removed/Fixed:** what changed
- **Why:** the reason, when not obvious
- **Where:** files, tables, endpoints, or spec sections
```

---

## 2026-11-25 — Bio failures report a reason

- **Fixed:** Profile-bio generation no longer collapses every failure into “No bio could be generated.” The service now returns a `reason` (`not_configured`, `search_failed`, `empty_results`, `model_failed`, or `ungrounded`), logs that reason plus the provider kind server-side with no names, emails, or search text, and the profile card shows specific copy. A missing Tavily/DeepSeek key in a deployment now says so instead of looking like a data problem; an empty search and an ungrounded answer are distinguished too.
- **Root cause found:** the documented model ID was invalid. `DeepSeek-V4.1-Flash-1017` is rejected by `api.deepseek.com` with 400 (“The supported API model names are deepseek-flash, deepseek-v4-pro”); with that value in `DEEPSEEK_MODEL`, every bio failed. The spec, setup checklist, `CLAUDE.md`, the Finder reference, and `.env.example` now use **`deepseek-flash`**; the deployed environment needs `DEEPSEEK_MODEL=deepseek-flash` and a redeploy.
- **Why:** Bios were failing with a generic message while the exact provider pipeline was verified working locally against both Tavily and DeepSeek; the cause was hidden by the silent degradation path and a stale model ID in the setup docs.
- **Where:** `lib/bio/service.ts`, `components/common/contact-profile-dialog.tsx`, `lib/bio/service.test.ts` (reason cases), `docs/reference/contact-profiles.md`, `gatherer-project-spec.md`, `gatherer-setup-checklist.md`, `CLAUDE.md`, and `.env.example`. Typecheck, lint, 1150 tests in 86 files, and build pass. **Merged to `main` at `4046517` (branch `m7-bio-failure-reasons-2026-11-25-011107`, kept).**

## 2026-11-25 — M7 merged to main

- **Changed:** The M7 work — Finder, the swappable Generect provider, LinkedIn lead import, contact profile cards and bios, company logos, multi-list add, highlighted-row list pickers, cross-folder list moves, optional lead emails, idempotent draft creation, and three review passes — is merged to `main` at merge commit `4dc973e` (branch `milestone-7-finder-import-profiles-2026-11-24-022320`, kept). Not deployed or production-verified; migration `20261124120000` is applied to the linked project.
- **Why:** Every merge-blocking review finding is fixed and the checks pass; deployment and production verification are the remaining milestone steps.
- **Where:** merge commit `4dc973e`; no new code in this entry. Typecheck, lint, 1147 tests in 86 files, and build pass on the merged tree.

## 2026-11-25 — M7 review High/Medium fixes; Low notes deferred to M8

- **Fixed (High):** the wizard preview's base render no longer breaks on a subjectless follow-up with a per-recipient subject override. The base's inherited subject now comes from the step's own subject source (`inheritedSubjectForStep`), so a recipient override cannot blank it; when a step needs the override to render at all, `renderPreviewBase` computes the subject and body bases independently, so a body repair cannot freeze the subject (and vice versa). Regression tests cover both fields.
- **Fixed (Medium):** a new Finder search clears the bio-request marker, so an aborted or failed bio request can be retried; a cached bio is still never re-bought.
- **Applied (deployment):** migration `20261124120000_sequence_create_idempotency.sql` was applied to the linked project on 2026-11-25 (`npx supabase db push --remote`); nothing remains pending for this branch.
- **Deferred to M8 (Low):** one-word Finder name shows a domain error; list-refile error mapping and non-transactional move+rename; idempotent create retry does not reconcile a changed name/audience; import cache-write failure is unlogged; `isFinderLookup` does not validate `bio`; the logo fetch's denylist SSRF guard and one-chunk read overrun; stale helper-extraction comments; and the late “Added to …” message can show on a later result. None affects send or data safety.
- **Why:** Clear the blocking/High/Medium findings from the second `/review-branch` pass and schedule the remaining Low notes for the next milestone.
- **Where:** `lib/sequences/preview-base.ts` (new), `app/api/sequences/[id]/preview/route.ts`, `components/finder/finder-workspace.tsx`, `lib/sequences/preview-base.test.ts` (new). Typecheck, lint, **1,147 tests in 86 files**, and `npm run build` pass.

## 2026-11-24 — M7 review fixes and deferred-helper cleanups

- **Fixed:** Profile-card **Regenerate** now actually replaces a stored bio: both bio routes accept an optional `{ regenerate: boolean }` body, the service skips the cache short-circuit when set, and the dialog sends it from Regenerate (Generate remains a normal request). A failed regeneration saves nothing and leaves the old bio in place.
- **Fixed:** The Finder page has an `error.tsx` boundary. `POST /api/finder/search` sets `maxDuration = 60`. A Finder bio cache-write failure still returns the generated bio (best-effort, logged). A failed `found_emails` insert returns the paid provider result with `persisted: false` — the page shows the email read-only and disables Add/Bio until a search stores it — instead of a 500. The Finder workspace nulls the aborted bio request and checks `signal.aborted`, so a previous search's bio cannot appear under a later result.
- **Changed:** Editing one field in the wizard **Preview** no longer freezes the other: the preview response returns the step's own render as `base_subject`/`base_html`, and the save helpers store null (inherit) for any field still equal to it or blank. Editing only the subject lets later template or lead-data changes still reach that recipient; an override that repairs a step which cannot render alone is kept (`has_subject_source` was removed).
- **Changed:** Refiling a list through the edit dialog now goes through `move_list` (target container's complete order with the moved list appended, source renumbered), so positions never duplicate or gap.
- **Changed:** The duplicated helpers are single modules: `selectInBatches` (`lib/supabase/batch.ts`) and `emailDomain` (`lib/email/domain.ts`), the latter now shared by the audience classifier, opt-out flow, and bio service.
- **Added:** Idempotent draft creation: `POST /api/sequences` accepts a browser `client_token` (migration `20261124120000_sequence_create_idempotency.sql` adds nullable `sequences.client_token` and a partial unique index; applied to the linked project on 2026-11-25), and the wizard reuses one token per draft, so a retry after a lost response returns the existing draft instead of a second empty one.
- **Why:** Clear the blocking and Medium findings from the M7 branch review and the non-blocking review notes deferred from M5.
- **Where:** `lib/bio/{service,schema}.ts`, `app/api/{leads,companies}/[id]/bio/route.ts`, `components/common/contact-profile-dialog.tsx`, `components/finder/{finder-result,finder-workspace}.tsx`, `lib/finder/{service,types}.ts`, `app/api/finder/search/route.ts`, `app/(app)/finder/error.tsx`, `lib/supabase/{batch,lists,sequences}.ts`, `lib/email/domain.ts`, `lib/sequences/{schema,audience}.ts`, `lib/supabase/templates.ts`, `app/api/sequences/route.ts`, `components/sequences/wizard/sequence-wizard.tsx`, and the related tests. Typecheck, lint, **1132 tests in 85 files**, and `npm run build` pass.

## 2026-11-24 — Import company removed; Add company only

- **Removed:** The LinkedIn **Import company** feature is gone at Ben's request. The Companies page now has only **Add company**. Deleted `POST /api/companies/import`, `components/companies/import-company-dialog.tsx`, the company snippet/AI extraction (`extractCompanyFromSnippet`, the company prompt/schema/grounding, `pickCompanyWebsite`, `readSizeFromResults`), the company prefill props on `CompanyDialog`, and their tests. **Import lead** is unchanged.
- **Why:** Ben wants company creation to be manual; the import path was producing wrong fields and is no longer wanted.
- **Where:** `app/api/companies/import/**`, `components/companies/{import-company-dialog,companies-workspace,company-dialog}.tsx`, `lib/import/{types,service,profile,extract}.ts`, and `lib/import/{profile,service,extract}.test.ts`. No schema, migration, or database change. Typecheck, lint, 1123 tests in 84 files, and build pass.

## 2026-11-24 — Company import fills website and size

- **Fixed:** LinkedIn company import was returning only name and location for pages like Sway — and then guessed the wrong website (`swaysolutions.com` instead of `swaysolutions.com.au`). The company search adds `employees` to the slug so LinkedIn's indexed snippet includes the size block; the snippet reader now prefers the stated **Company Size range** (`2-10 employees`) over a current headcount, and takes the website from the page's Website field or an **About contact email/link** (`contact@swaysolutions.com.au` → `swaysolutions.com.au`), ignoring free-mail, social, and aggregator domains. `Headquarters:`/`Locations` are read directly. One open-web search remains only as a last resort when the page states neither field.
- **Why:** Ben imported Sway and expected the LinkedIn page's own size range and About website to prefill.
- **Where:** `lib/import/profile.ts` (snippet parsing, About email/link, size priority, `pickCompanyWebsite`, `readSizeFromResults`), `lib/import/service.ts` (the company query and conditional fallback), `lib/import/extract.ts` (aggregator list, size prompt, token grounding), and tests in `lib/import/{profile,service}.test.ts`. Live check: Sway Solutions returns `swaysolutions.com.au`, `Sydney, NSW 2000, AU`, and `2-10 employees`. No LinkedIn page is fetched. Typecheck, lint, 1144 tests in 84 files, and build pass.

## 2026-11-24 — Mailbox "Next send" column removed; queue page recorded as a V1 idea

- **Removed:** The Settings > Mailboxes table no longer has the **Next send** column (the per-mailbox `next_send_not_before` timestamp). Mailbox, Status, Daily cap, Token age, and Actions remain.
- **Why:** The random 2–5 minute gap between sends makes the timestamp more confusing than useful there; Ben would rather inspect the actual sending queue.
- **Added (docs only):** A V1 later-version idea in spec §1.7: a **Queue page** in the Sequences area showing the emails needing to send — what is scheduled and waiting, the mailbox, when it is due, and any hold or block — as a read-only view of the existing `messages` queue. Its shape and open questions are recorded; nothing is built.
- **Where:** `components/settings/mailboxes-workspace.tsx` (header, cell, and the now-unused date-formatter import); spec §1.7 and `project_status.md` "Later versions (not scheduled)". No schema, API, or scheduling change; `mailboxes.next_send_not_before` still drives the engine.

## 2026-11-23 — People portraits removed; initials only

- **Removed:** The people-photo feature is gone at Ben's request: leads show the initials badge again. Deleted the Tavily portrait search and `POST /api/leads/photos`, `lib/leads/{photo,photo-service}.ts` and its tests, the People-page backfill, the Tavily image support, and the avatar's portrait sizing.
- **Unchanged:** Companies keep their auto-generated website logos, fitted with `object-contain` so the whole logo sits inside the circle.
- **Why:** Ben wants people to stay as initials; the portrait search added cost and uncertainty without being wanted.
- **Where:** `components/common/contact-avatar.tsx`, `components/leads/{lead-columns,leads-workspace}.tsx`, `lib/leads/types.ts`, `lib/supabase/leads.ts`, `lib/providers/{tavily,tavily-format}.ts`, deleted `app/api/leads/photos/**` and `lib/leads/photo*.ts`. The applied `leads.photo_url`/`photo_checked_at` columns are left in place but unused; dropping them needs a new migration and Ben's approval. Typecheck, lint, 1131 tests in 84 files, and build pass.

## 2026-11-23 — People portraits via Tavily; avatar fitting fixed

- **Changed:** People avatars no longer show the LinkedIn mark. Each lead with a LinkedIn URL gets one Tavily image search (name + company + "headshot"); an image is used only when its title or description names the person (preferring a company match), with logo/banner captions rejected. The chosen URL is stored in `leads.photo_url`, and `photo_checked_at` records the lookup even on a miss so each lead is searched once. The People page backfills the visible leads in batches of 12.
- **Why:** Ben wanted the actual person's face in the contact badge, not a generic LinkedIn icon, and asked for correct cropping. A LinkedIn-only image search returns no images, and the spec forbids fetching LinkedIn, so Tavily supplies portraits from the open web.
- **Display:** Company logos use `object-contain` (the full logo inside the circle), portraits use `object-cover object-top` (fills the circle, keeps faces), and a failed image reveals the initials underneath.
- **Where:** migration `20261123160000_lead_photos.sql` (additive: `photo_url`, `photo_checked_at`; applied to the linked project on 2026-11-23), `lib/leads/{photo,photo-service}.ts`, Tavily image results in `lib/providers/{tavily,tavily-format}.ts`, `POST /api/leads/photos`, the automatic backfill in `components/leads/leads-workspace.tsx`, and `components/common/contact-avatar.tsx`. Typecheck, lint, 1142 tests in 85 files, and build pass; no browser run yet.

## 2026-11-23 — Automatic company logos and LinkedIn avatars

- **Added:** A company's contact avatar now shows the company's website icon when one can be found, and a person with a LinkedIn URL shows the LinkedIn mark. The icon is discovered once when the company is created or its website changes: the server reads the homepage (4s timeout, 256KB cap), prefers the apple-touch icon, then an SVG, then the largest declared favicon, and stores the resulting URL in the new `companies.logo_url`. Unreachable sites, pages without an icon, and image-load failures all fall back to the existing initials avatar.
- **Why:** Ben wanted a company's logo to appear automatically from its website, and a LinkedIn profile to be recognizable at a glance instead of a pastel initial.
- **Where:** `lib/companies/logo.ts` (pure icon discovery and host guard), `lib/companies/logo-service.ts` (bounded fetch), `lib/supabase/companies.ts` (resolve on create and on website change, select `logo_url`), `components/common/contact-avatar.tsx` (logo / LinkedIn / initials), the People and Companies columns and profile cards, `lib/companies/logo.test.ts`, and migration `20261123150000_company_logos.sql` (additive: nullable `companies.logo_url` with an http(s)/500-character check; applied to the linked project on 2026-11-23). Typecheck, lint, and 1131 tests in 84 files pass; no browser run yet.

## 2026-11-23 — LinkedIn import picks the main current role, not the newest one

- **Changed:** The deterministic LinkedIn profile reader no longer takes the first `… at … (… to present)` experience entry. It scores every current entry against the profile's own headline and About text, prefers the role at the company the headline names, uses longer tenure as a tiebreak, and penalizes advisor/board/consultant/investor/mentor titles unless the profile presents one as primary. A headline that names a company absent from the experience list wins when every listed current role is a side role. The DeepSeek extraction prompt now applies the same rule instead of asking for "the current" role.
- **Why:** A profile can list a recent advisor or board seat above the person's actual job (for example, "Advisor at Beta" above "Chief Executive Officer at Alphabet"). Importing the newest entry prefilled the wrong company and title.
- **Where:** `lib/import/profile.ts` (`readExperience`, `chooseMainRole`, and the matching/tenure/side-role scoring helpers), `lib/import/extract.ts` (`LEAD_EXTRACTION_INSTRUCTIONS`), `lib/import/profile.test.ts` (seven cases), and `docs/reference/finder.md`. No API, schema, or UI change. Typecheck, lint, and 1129 tests in 84 files pass.

## 2026-11-23 — AI personalization moved to later versions; reliability becomes M8

- **Changed:** DeepSeek personalization is no longer an MVP milestone. It moves to spec §1.7 as a V1 later-version item (with its requirements retained), and **M9 (reliability, observability, and failure-proofing) is renumbered M8**. MVP is now M0–M8.
- **Why:** Ben judged personalization more advanced than needed right now, while reliability matters for real sending.
- **Where:** spec §1.5, §1.6, §1.7, §2.3–§2.9; `project_status.md`, `CLAUDE.md`, `architecture.md`, `README.md`, `reference_docs.md`, `docs/reference/{reliability,demo-site}.md`, and the `/change-docs`, `/git-branch`, and `/production-verification` commands. Docs only; no code, schema, or API change. Historical changelog entries keep their original milestone numbers.

## 2026-11-23 — People and Companies profile cards with generated bios

- **Added:** Single-clicking a lead's or company's name now opens a read-first profile card instead of the edit form: contact avatar, name, and the record's key facts on the left (email/company/title/LinkedIn for a person; website/location/size/tags for a company), and a three-sentence bio on the right. When no bio is cached, the card shows **Generate bio**, which runs one Tavily search and one DeepSeek summary, grounds the result with the shared bio splitter, and caches it on the record. **Edit** opens the existing form; double-click still edits the name cell inline.
- **Length and resilience:** every generated bio is capped at **65 words / 400 characters** (`lib/bio/text.ts`, shared with the Finder bio; both prompts ask for it and `capBio` enforces it), and cards apply the cap again on display so older cached bios cannot stretch the popup. The cache write is best-effort: a generation still returns and shows the bio if the save fails, with the underlying message logged and surfaced in development.
- **Relevance and persistence:** the person prompt now requires a professional biography — current role, relevant career background, and one notable work fact — and forbids college clubs, sports, hobbies, volunteering, and personal life (education only when directly relevant); the company prompt stays on the business. A bio is stored once per contact and never regenerated automatically; the workspace also keeps generated bios in a session map so closing and reopening a card shows the same text immediately, and a deliberate **Regenerate** action replaces a stored bio on request.
- **Why:** Ben wanted a single click on a lead or company to show who they are and what they do, like the Finder result, rather than jumping straight into an edit form.
- **Where:** migration `20261123140000_contact_bios.sql` (additive: `bio`, `bio_sources`, `bio_generated_at` on `leads` and `companies`; applied to the linked project on 2026-11-23), `lib/bio/{prompts,text,service}.ts` (the Finder bio now re-exports the shared prompts/splitter), `POST /api/leads/:id/bio`, `POST /api/companies/:id/bio`, `components/common/contact-profile-dialog.tsx`, `components/{leads,companies}/**`, and `lib/supabase/{leads,companies}.ts`. A Finder add copies the lookup's cached bio onto the new lead. Typecheck, lint, and the full suite and build pass; the profile card is not browser-tested and the bio is not production-verified.

## 2026-11-23 — List pickers use highlighted rows

- **Changed:** Every list picker now uses Gatherer-blue highlighted rows instead of checkboxes: the Finder **Add to lists** dialog, the People/Companies bulk **Lists** dialog (add and remove, with a partial highlight when only some of the selection is in a list), and the **Lists** field in the Add/Edit lead dialog. Tapping a row toggles it.
- **Why:** Ben prefers the highlight interaction the Finder dialog used and wants it consistent across the app.
- **Where:** `components/lists/list-option.tsx` (new shared row), `components/finder/add-to-list-dialog.tsx`, `components/lists/list-membership-dialog.tsx`, `components/leads/lead-dialog.tsx`. No API or schema change; typecheck and lint pass.

## 2026-11-23 — Finder result card and multi-list Add

- **Changed:** The Finder result now looks like a People-table row: a contact-avatar initials badge beside the name and email, with the three-sentence bio in a right-hand column (left-bordered at `sm` and up, stacked below on mobile). The **Add to lists** dialog adds the new lead to every chosen list in one click (1–50 unique lists); the card then reports the number of lists.
- **Why:** Ben wanted the result to read as a lead at a glance and to file one contact into several lists at once instead of one list per add.
- **Where:** `components/finder/{finder-result,add-to-list-dialog,finder-workspace}.tsx`, `lib/finder/{schema,service}.ts`, `POST /api/finder/:id/add` (now `list_ids`, reusing `listIdsSchema` from `lib/leads/schema.ts`), and tests in `lib/finder/{schema,service}.test.ts`. No schema or migration change. Typecheck, lint, 1087 tests in 80 files, and build pass; Tavily and DeepSeek were verified live for the John Ott / compliment.ai lookup (five results, three grounded sentences).

## 2026-11-23 — Research page recorded as a V1 later-version idea

- **Added:** A planned V1 **Research** page in spec §1.7: one place to go deeper on a lead or company and keep the findings and notes with that record instead of scattered across tabs.
- **Why:** Ben wants the idea on the roadmap, but its shape is deliberately open — whether it is a top-level page or a record tab, one note versus a timestamped notebook, hand-written versus AI-assisted research, and whether it spans leads and companies — so the open questions are recorded instead of a design.
- **Where:** spec §1.7; `project_status.md` "Later versions (not scheduled)". No code, schema, or API change; nothing is scheduled and it is not part of M0–M8.

## 2026-11-23 — Sidebar drag-and-drop moves lists between folders

- **Added:** Dragging a list row in the sidebar can now drop it into a different folder, or into Unfiled, instead of only reordering it inside its own container. The hovered row decides the position, dropping over a folder header appends to that folder's end, and an empty Unfiled drop zone appears during a list drag. The source container is renumbered so the move leaves no gap, and dropping back on the source container is a plain reorder. Folders themselves stay top-level (no nested folders).
- **Why:** Ben could reorder lists but could not move one from a folder such as Lehigh into another folder, or out of Unfiled, without opening the list's edit dialog.
- **Where:** `lib/lists/tree-edit.ts` (new pure tree order/move helpers), `components/lists/list-panel.tsx` (cross-container drag preview, drop targets, `persistMove`), `POST /api/lists/move`, `lib/supabase/lists.ts` `moveList`, and migration `20261123130000_move_list_between_folders.sql` (additive: service-role-only `move_list` RPC, applied to the linked project on 2026-11-23). Typecheck, lint, 1084 tests in 80 files, and build pass; not browser-tested.

## 2026-11-23 — Leads can be saved without an email

- **Changed:** A lead's email is now optional. The Add/Edit lead form, inline email cell, `POST /api/leads`, and `PATCH /api/leads/:id` accept a blank, null, or omitted email and store NULL; `leads.email` remains `citext` and unique when present. Import lead already prefilled a blank email when the finder had no verified address — that lead can now be saved, so LinkedIn-only contacts can be organized and reached there. A blank email no longer shows an “Enter it here” note. `LeadRow.email` and `AudienceLead.email` are nullable end to end.
- **Safety:** Sending still requires an address. The sequence wizard classifies a lead with no email as **Blocked — No email address**, so it is never selectable or passed to `launch_sequence()`; the engine also maps a cleared email on an already-enrolled lead to `invalid_recipient` (a clean failure) instead of crashing on a null.
- **Why:** Many contacts have no verified email; Ben still wants to record and organize them, often to reach out on LinkedIn.
- **Where:** migration `supabase/migrations/20261123120000_leads_email_optional.sql` (applied to the linked project on 2026-11-23), `lib/leads/{schema,types}.ts`, `lib/supabase/leads.ts`, `lib/sequences/{types,audience}.ts`, `lib/supabase/{sequences,messages,enrollments}.ts`, `lib/engine/types.ts`, `components/leads/{lead-dialog,lead-columns}.tsx`, `components/sequences/wizard/{audience-columns,audience-stage,wizard-utils}.tsx`, and tests in `lib/leads/schema.test.ts` and `lib/sequences/audience.test.ts`. Typecheck, lint, **1073 tests in 79 files**, and build pass (one DeepSeek env test timed out under full parallel load and passed when re-run alone).

## 2026-11-23 — Finder "Add to list" fills the lead's company

- **Fixed:** Adding a Finder result to a list now stores the searched company domain (for example `acme.com`) as the lead's company instead of leaving it blank. The name and email were already carried over; the company was the one fact the lookup held but discarded.
- **Why:** Ben expected the company he types into the Finder search to appear in the People table with the found contact.
- **Where:** `lib/finder/service.ts` (`addFinderLookupToLead`), `lib/finder/service.test.ts`, and spec §1.5 / `docs/reference/finder.md`. No schema or API change.

## 2026-11-20 — Finder vendor moves from Hunter to Generect

- **Added:** `lib/finder/generect.ts`, a Generect Find email adapter behind the existing `EmailFinderProvider` interface: `POST https://api.generect.com/api/v1/email/find/` with `Authorization: Token <key>`, looking up by LinkedIn profile URL (imports) or first/last name + company domain (Finder search). It maps Generect's `result` (`valid`/`invalid`/`unknown`) and `catch_all` (→ `accept_all`) to the existing statuses, stores a null `valid_email` as `unknown`, and treats a `meta.status: "error"` body as unavailable. `lib/finder/provider.ts` now returns it; `hunter.ts` is kept for a one-line revert.
- **Changed:** Cache rows are tagged with the adapter's `name` (`generect`), so the two vendors' `found_emails` rows never satisfy each other's lookups; `provider` is now a required argument in the `found_emails` repository. A new `insufficient_funds` provider kind maps HTTP 402 (Generect's "Insufficient funds") to `402 finder_insufficient_funds` instead of the misleading invalid-domain message. `.env.example` and `lib/env.ts` gained `GENERECT_API_KEY`; `HUNTER_API_KEY` is read only if Hunter is selected.
- **Why:** Hunter requires a paid subscription before it issues an API key; Generect bills only when a valid email is found, which fits Ben's low volume.
- **Where:** `lib/finder/{generect,provider,service,types,domain}.ts`, `lib/import/service.ts`, `lib/providers/http.ts`, `lib/env.ts`, `.env.example`, `app/api/finder/search/route.ts`, `lib/api/error-copy.ts`, `lib/supabase/found-emails.ts`, and tests (`lib/finder/generect.test.ts` is new). Generect returns no employer or position, so the import form's employer/title gap-fill is now inert. Typecheck, lint, **1071 tests in 79 files**, and build pass. `GENERECT_API_KEY` is not set and no live Generect lookup has been run; an equivalent 10-lookup spot-check is still owed.

## 2026-11-20 — Remove the Beast Mode easter egg

- **Removed:** The Beast Mode easter egg is gone: the triple-tap logo activation, the dark `.beast` palette with its `#FF5F1F` accent, the orange logo and favicon swap, the floating muted video pop-up, the audio track, and the inverted email bodies. The app always renders in its normal light theme.
- **Why:** Ben asked to remove the easter egg (video, music, and dark mode) and nothing else.
- **Where:** deleted `components/app-shell/beast-mode.tsx` and `public/beast/` (video, audio, orange lockup, favicon); removed the `useBeastMode`/`BeastModeProvider`/`BeastModeVideo` wiring from `components/app-shell/{app-shell,left-nav,logo}.tsx`, the `useBeastModeActive` inversion from `components/common/email-body.tsx`, and the `.beast`/`.beast-invert` rules from `app/globals.css`. Typecheck and lint pass; not browser-tested.

## 2026-11-20 — One Lists dialog replaces Add to list / Remove from list

- **Changed:** The People and Companies selection bars now have a single **Lists** button instead of two buttons. It opens one dialog listing every list with a checkbox: checked when the whole selection belongs to it, indeterminate when only some members do, and empty otherwise. Saving applies the boxes the user changed — a newly checked list adds the selection and a newly unchecked list removes it — in one request, so unchecking the current list and checking another moves the records in one step. Unchecking every list removes those memberships only; the records are not deleted. The button stays disabled until at least one box differs from its original state.
- **Why:** Ben found the two separate dialog flows repetitive and asked for the same window to add and remove.
- **Where:** `components/lists/list-membership-dialog.tsx` (single-mode dialog), `components/{leads,companies}/*-workspace.tsx` (one toolbar button, per-list membership counts), `lib/lists/schema.ts` (`set_lists` with `add_list_ids` / `remove_list_ids`, replacing `add_lists`/`remove_lists`), `lib/supabase/{leads,companies}.ts` (`setLeadLists` / `setCompanyLists`), `app/api/{leads,companies}/bulk/route.ts`, and `lib/lists/schema.test.ts`. Typecheck, lint, **1057 tests in 78 files**, and build pass locally; not browser-tested.

## 2026-11-20 — Fix LinkedIn import (exact-page search, snippet fallback, Hunter by handle)

- **Fixed:** LinkedIn import failed with `import_unavailable` ("The import is unavailable right now") whenever the DeepSeek call failed, because the extraction had no other source. The local `DEEPSEEK_API_KEY` is rejected by `api.deepseek.com` with 401 (`Authentication Fails … api key … is invalid`), so every import hit that path. Import now works end to end with or without the model.
- **Changed:** The Tavily search is now the page **slug** with `include_domains: ["linkedin.com"]` (ten results) instead of the pasted URL, and only a result whose URL is that exact page is accepted — search for the URL used to return other people named Daniel Cohen, which could prefill the wrong person. `lib/import/profile.ts` (new, pure) locates the page and reads name/company/title (or company name/website/location/size) from its own snippet; the grounded DeepSeek extraction still runs when configured and takes precedence, and any model failure degrades to the snippet instead of failing. Hunter now runs with `linkedin_handle` (full name and company/domain as corroboration) and its resolved employer/position fill gaps; a 404 is reported as `email_not_found` rather than a lookup failure.
- **Why:** Ben reported that Import lead was unavailable and that pasting a LinkedIn URL should simply prefill the lead.
- **Where:** `lib/import/{service,profile,extract}.ts`, `lib/providers/tavily.ts` (`includeDomains`), `lib/finder/{types,hunter,service}.ts` (`linkedin_handle`, `position`, `company`), tests in `lib/import/{profile,service}.test.ts` and `lib/finder/hunter.test.ts`; deep dive in [`docs/reference/finder.md`](docs/reference/finder.md). Live checks (2026-11-20, local): `danielacohen04` → Daniel Cohen / Lehigh University / Finance and Accounting Major (no email; student profile), `satyanadella` and `williamhgates` → full fields and a verified email. Typecheck, lint, **1054 tests in 78 files**, and build pass. Still not deployed; a valid `DEEPSEEK_API_KEY` is needed to verify the AI path and the Finder bio.

## 2026-11-19 — M7 Finder and LinkedIn import (local)

- **Added:** The Finder page and its owner-gated APIs: `POST /api/finder/search` (cached Hunter Email Finder lookup; cache hit spends no credit), `POST /api/finder/:id/bio` (one Tavily search plus one DeepSeek call for a grounded three-sentence bio, cached on the row), and `POST /api/finder/:id/add` (creates a lead in a chosen list only on click). Only `valid`/`accept_all` display; every other status is stored in `found_emails` but hidden, and no bio is generated for it. Hunter sits behind the `EmailFinderProvider` interface with a single swap point in `lib/finder/provider.ts`. **Import lead / Import company** buttons now sit beside Add on the People and Companies pages; `POST /api/leads/import` and `POST /api/companies/import` classify the pasted LinkedIn URL, run one basic-depth Tavily search, extract strict-JSON fields with DeepSeek, ground every value in the results (dropping ungrounded and aggregator values), and for leads run Hunter on name + company/domain. The Add form opens prefilled and nothing is saved until Add; LinkedIn is never fetched. New modules: `lib/providers/*` (one-attempt JSON fetch with `ProviderError`, Tavily adapter and result shaping), `lib/ai/deepseek.ts` (AI SDK 7 `generateText` with `Output.object`, `maxRetries: 0`), `lib/finder/*`, `lib/import/*`, and `lib/supabase/found-emails.ts`. No migration: `found_emails` and its owner-only RLS already existed.
- **Why:** M7 is the finder/cache/bio and LinkedIn-prefill milestone (spec §1.6 M7).
- **Where:** the modules above, `app/api/finder/**`, `app/api/{leads,companies}/import`, `components/finder/**`, `components/{import,leads,companies}/**`; `package.json` adds `ai@7.0.177` and `@ai-sdk/deepseek@3.0.88`; deep dive in [`docs/reference/finder.md`](docs/reference/finder.md). Typecheck, lint, **1036 tests in 77 files**, and build pass. Live checks against the linked project: `found_emails` insert/read/race re-select/cleanup; an import reaches DeepSeek; a bio failure degrades to `{ bio: null }`. The configured `DEEPSEEK_API_KEY` returned 401, so the bio and import happy paths, a browser run, and the deployment are not yet verified. Hunter spot-check: 10 lookups → 4 `valid`, 2 `accept_all`, 4 no email; no separate Verifier call.

## 2026-11-19 — Production verification of M6 (partial)

- **Changed:** M6 was exercised on production at `https://gatherer-umber.vercel.app` (assumed deployed commit `babbaee`). The Inbox listed a real reply and the sequence filter narrowed from 1 to 0 and back to 1; the thread opened with both messages in sandboxed HTML iframes; the sequence detail showed the three tabs, the Overview step timeline, the nine Performance stats, and the Engagement list with replied and not-engaged contacts, last activity, and the proxy-open tooltip; a draft showed `No contacts in this sequence.`. The four new routes returned 401 without cookies, an unknown thread returned 404 `thread_not_found`, `/leads` redirected to login, the Inbox had no horizontal scroll at 375px, and no app console errors appeared (the seven console errors were the deliberate boundary probes). A reply sent from the Inbox posted 200 and appeared in the same thread from the sending mailbox; after the 5-minute poll the Inbox still showed 1 reply, the sent reply was only an own message in the thread, and Performance/Engagement were unchanged.
- **Why:** production verification is the M6 completion gate.
- **Where:** `Core Documentation/project_status.md`, `changelog.md`, `CLAUDE.md`. Deferred: the ~6-minute inbound-reply timing and the failed-send draft/error path (the temporary-suppression refusal was blocked by the safety classifier). M6 remains In progress.

## 2026-11-19 — Merge M6 Inbox and Engagement into main

- **Changed:** M6 is merged to `main` at `83f96c0`. The branch adds the two-pane Inbox (live Gmail thread, rich HTML replies recorded in `manual_replies` with `client_token` idempotency and `pending → sent | failed | unknown` reconciliation), the three-tab sequence detail (Overview with a step timeline / Performance / Engagement), four owner-gated routes, and the Beast Mode easter egg. It also carries the `/git-main` review-fix loop, the removal of the `git-guard` hook, and the first through sixth review rounds.
- **Why:** the branch passed its bounded review loop and the full check set; deploying and verifying M6 on production is the remaining milestone gate.
- **Where:** the M6 files and migrations listed in the preceding entries; `Core Documentation/CLAUDE.md`, `project_status.md`, `changelog.md`. Typecheck, lint, **960 tests in 65 files**, and build pass. Not deployed or production-verified yet.

## 2026-11-19 — Fix the sixth M6 review round

- **Fixed:** A bottom-posted opt-out after a quoted original (“stop emailing me”, “stop sending these”, “No more emails”, “I don’t want any more emails”, “I want to stop”) is matched again as an unsubscribe. The restored forms are anchored to their own line, so a quoted original’s inline “... wrote: stop emailing” and the sequence footer still do not suppress a benign reply. Regression tests cover both sides.
- **Fixed:** A failed **Refresh conversation** after `409 reply_unknown` keeps the ready thread view and the composer mounted, so its draft and idempotency token survive; the refresh error appears above the conversation instead of replacing it. This closes a path where losing the token and retyping could resend an already-accepted reply.
- **Fixed:** The sequence-detail loading fallback no longer duplicates the header and tab chrome, and the Sequences sub-nav marks All Sequences active on the Performance and Engagement tabs.
- **Docs:** Corrected stale M6 details in `README.md` (rich replies, three tabs, 960 tests), the M6 plan and M7–M9 note in `/production-verification`, the `QUOTE_START`/test-count evidence and a broken HTML comment in `project_status.md`, and the applied-migration note in the inbox reference doc.
- **Why:** the `/git-main` review pass found the suppression regression and the refresh-failure token loss; the rest are documentation and UI corrections in the same diff.
- **Where:** `lib/poll/optout-text.ts` and its tests, `components/inbox/inbox-workspace.tsx`, `app/(app)/sequences/[id]/(detail)/loading.tsx`, `components/app-shell/nav-config.ts`, `README.md`, and the living docs. Typecheck, lint, **960 tests in 65 files**, and build pass.

## 2026-11-19 — Remove the git guard hook

- **Removed:** `.claude/hooks/git-guard.mjs` and its `PreToolUse` entry in the git-ignored `.claude/settings.local.json`. The rule that Claude never commits, pushes, merges, or rewrites history unless Ben invokes `/git-branch` or `/git-main` remains in both `CLAUDE.md` files, now as a standing instruction rather than mechanical enforcement.
- **Why:** Ben removed the hook deliberately on 2026-11-19. The `/git-main` fix loop still runs only under his typed command, so the approval rule is unchanged in practice.
- **Where:** `.claude/hooks/git-guard.mjs`, `.claude/settings.local.json` (git-ignored), `CLAUDE.md`, `Core Documentation/CLAUDE.md`, `Core Documentation/project_status.md`. No app code.

## 2026-11-19 — Fold the review-fix loop into `/git-main`

- **Changed:** `/git-main` now repeats a bounded cycle instead of stopping at the first blocking finding. Each cycle runs the `/review-branch` procedure (reviewer subagent included) plus the command's own blocking checklist, fixes Blocker/High, substantive Medium, and failed-check findings, commits and pushes each fix on the same branch through the `/git-branch` procedure, and re-reviews. It merges only when a full cycle is clean; the default cap is three review passes (`--max-cycles N`, 1–6), and the last pass is verification-only. Low, stylistic, and pre-existing findings are reported and deferred, and a fix that needs a product decision stops the loop.
- **Why:** Ben wanted merge-blocking and otherwise important review findings fixed automatically instead of stopping `/git-main`, fixing by hand, and rerunning the whole sequence.
- **Where:** `.claude/commands/git-main.md` and the workflow text in `Core Documentation/CLAUDE.md`. Ben's `/git-main` prompt still authorizes every commit and push the loop makes. No code, schema, or test changes.

## 2026-11-19 — Fix the fifth M6 Inbox review round

- **Fixed:** A `409 reply_unknown` keeps the draft and its idempotency token. The composer now offers **Refresh conversation** (a refetch that leaves the composer mounted) and the copy directs the user to press Send again to re-check, using **Start over** only after confirming nothing was sent — closing the stale-pane path that could send a second copy.
- **Fixed:** An idempotent replay is flagged `replayed` and the composer refetches instead of rendering the current draft, so an edited body is never shown as the message that was actually sent.
- **Fixed:** The opt-out matcher recognizes “no more emails”, “don’t want any more emails”, “stop (all) emails”, sentence-initial “please stop.”, and a truncated `On <date>` attribution without `wrote:`; it no longer over-suppresses “do not contact my colleague”, “I never email on weekends”, “We should stop.”, or “Let’s stop.”, and it recognizes a bottom-posted “remove me”/“take me off”/bare “unsubscribe” line.
- **Fixed:** The fresh reply token is generated at the dispatch site (the reducer is pure), numeric entities decode after the named ones (`&#38;lt;` stays literal), and the standing docs no longer enumerate per-fix commit SHAs; the browser-verification wording is consistent.
- **Why:** the fifth `/review-branch` round found the residual duplicate path, the matcher misses and over-suppressions, the replay-body misrepresentation, and doc drift.
- **Where:** `components/inbox/{reply-composer,inbox-workspace}.tsx`, `lib/inbox/{reply-service,reply-draft,reply-text}.ts`, `lib/poll/optout-text.ts`, `lib/api/error-copy.ts`, tests, and the living docs. No migration. Typecheck, lint, **953 tests in 65 files**, and build pass.

## 2026-11-19 — Fix the fourth M6 Inbox review round

- **Fixed:** The composer keeps one idempotency token for the life of the draft; editing no longer rotates it, so a lost-response retry after an edit stays idempotent. Only a confirmed 200 or the new **Start over** action rotates it. The lifecycle is a pure reducer (`lib/inbox/reply-draft.ts`) with tests.
- **Fixed:** The opt-out matcher normalizes smart apostrophes, matches “do not send”/“never email”, and recognizes bottom-posted “please unsubscribe me”/“don’t email me” in the post-quote tail without matching a quoted footer’s generic “unsubscribe”.
- **Fixed:** `/api/engagement?sequence_id=` treats an empty value as all sequences, matching `/api/inbox`; stale docs (working tree, M6–M9 planned, ambiguous-reported-failed, duplicate mailbox sentence) were corrected.
- **Why:** the fourth `/review-branch` round found the token bound to the body text, matcher misses, and doc drift.
- **Where:** `components/inbox/reply-composer.tsx`, `lib/inbox/reply-draft.ts`, `lib/poll/optout-text.ts`, `app/api/engagement/route.ts`, tests, docs. No migration. Typecheck, lint, **933 tests in 65 files**, and build pass.

## 2026-11-19 — Fix the third M6 Inbox review round

- **Changed:** Inbox replies now follow an explicit `pending → sent | failed | unknown` lifecycle. The token is reserved with the RFC 822 Message-ID before `sendMessage`; success sets `sent`; auth/429/sender-4xx set `failed` (released for a same-token retry); an ambiguous send that cannot be confirmed from the thread or the RFC 822 search sets `unknown` and returns `409 reply_unknown` with copy telling the user to check the conversation, rather than reporting a false failure that invited a duplicate. `pending`/`unknown` tokens re-reconcile on a retry. Migration `20261119130000_manual_reply_reconcile.sql` adds `rfc822_message_id` and the status check (applied 2026-11-19); `sent_at` is set only on sent.
- **Fixed:** The composer parses an accepted 200 in its own try, remounts the editor after a send so undo cannot resend the body, and the displayed recipient follows the same anchor/Reply-To/fallback rules as the send. The opt-out matcher covers sentence-final “please stop”, bare stop lines in the own text, contractions, and “opt me out” while not scanning the quoted body for “unsubscribe”. Also fixed single-pass entity decoding, duplicate optimistic messages, the “Re:” subject, the 50k body cap, no-reply anchors, and the docs’ stale uncommitted/four-tab/no-migration claims.
- **Why:** the third `/review-branch` round found the unreconciled-ambiguous failure state, the pending-token dead end, the undo-resend path, opt-out misses, and stale docs.
- **Where:** `lib/inbox/{reply-service,reply,reply-text}.ts`, `components/inbox/{reply-composer,inbox-workspace}.tsx`, `lib/supabase/inbox.ts`, `lib/poll/optout-text.ts`, `lib/supabase/pg-errors.ts`, `lib/api/error-copy.ts`, `supabase/migrations/20261119130000_manual_reply_reconcile.sql`, tests, docs. Typecheck, lint, **933 tests in 65 files**, and build pass. The migration was applied to the linked project on 2026-11-19.

## 2026-11-19 — Fix the second M6 Inbox review round

- **Fixed:** A 200 reply response is parsed in its own `try`; a truncated or non-JSON body now clears the draft and refetches instead of falling into the generic error and keeping a draft that was already sent.
- **Added:** A browser-generated `client_token` idempotency key on `manual_replies` (migration `20261119120000_manual_reply_client_token.sql`, nullable column plus a unique partial index). The token is reserved as a `pending` row immediately before `sendMessage`, so a repeated POST returns the recorded sent result, a definite failure can retry with the same token, an unconfirmed send returns `409 reply_unknown` and is never blindly resent, and a concurrent submission cannot both send. The third-round entry above supersedes the original failed-token behavior. One token is kept per draft across edits; a confirmed send or Start over rotates it.
- **Changed:** An ambiguous Gmail failure now reconciles from the thread (`getThreadMetadata`, which is not subject to search-index lag) and only then falls back to `findMessageByRfc822Id`.
- **Fixed:** The reply anchor falls back to `From` when `Reply-To` is empty or malformed; the bare-“stop” matcher splits a quote that starts at position 0 and recognizes a bottom-posted bare “stop” without scanning the quoted body for “unsubscribe”; `replyHtmlToText` decodes link text once; the Inbox’s displayed recipient follows the same machine/auto skip as the send.
- **Added:** `lib/inbox/reply-service.test.ts` covering suppression, auth/pause, idempotent sent/failed tokens, definite and ambiguous failures, thread/search reconciliation, and post-send bookkeeping.
- **Fixed:** The remaining “four tabs”/`/steps` claims in `CLAUDE.md` and the Inbox reference doc; both now describe the three-tab detail.
- **Why:** a second `/review-branch` pass found the 200-parse path, search-index reconciliation, and no browser-to-API idempotency still allowed a duplicate send, plus the anchor and quote edge cases.
- **Where:** `components/inbox/reply-composer.tsx`, `lib/inbox/{reply-service,reply,reply-text,schema}.ts`, `lib/poll/optout-text.ts`, `lib/supabase/{inbox,poll,pg-errors}.ts`, `lib/api/error-copy.ts`, `supabase/migrations/20261119120000_manual_reply_client_token.sql`, tests, and docs. Typecheck, lint, **933 tests in 65 files**, and build pass. The migration was applied to the linked project on 2026-11-19 (`npx supabase db push --remote --yes`); the fixes were committed at `6db67ba`.

## 2026-11-19 — Fix the M6 Inbox review findings

- **Fixed:** Inbox replies now check the suppression list on the resolved recipient (email or domain) immediately before sending; a suppressed address returns `409 recipient_suppressed` instead of being emailed. Replying to a contact who merely replied remains allowed.
- **Fixed:** A timeout, dropped response, or 5xx from Gmail is reconciled by the RFC 822 Message-ID (`findMessageByRfc822Id`) before the reply is reported failed. If Gmail accepted it, the reply is recorded sent and returned as success, so the composer cannot invite a duplicate. A revoked token pauses the mailbox and returns `mailbox_not_active`; a missing thread returns 404 and other open failures return `502 thread_open_failed`.
- **Changed:** The reply's plain-text alternative now comes from `lib/inbox/reply-text.ts` and keeps paragraph/list breaks, link URLs, and image URLs instead of collapsing to a run-on line. The anchor prefers `Reply-To` and skips mailer-daemon/postmaster and auto-submitted messages, so a DSN or vacation responder is never the recipient.
- **Fixed:** The bare-“stop” matcher strips Gmail, Apple Mail, day-first, and Outlook quote headers and applies the strip to all three opt-out tests (a quoted footer containing “unsubscribe” no longer suppresses a benign reply); it also accepts “stop, thanks”/“stop please”.
- **Fixed:** `manual_replies` ids for the poll's defense-in-depth own-message check paginate past PostgREST's 1,000-row cap.
- **Fixed:** The engagement route comment and reference doc now describe the engaged-only API it actually returns; stale M6 documentation (text-only MIME, plain-text composer, four-tab detail, FWD stripping, test counts) was corrected.
- **Why:** the `/review-branch` pass found two High issues (suppression bypass, duplicate-reply risk) plus Medium/Low contract, matcher, and documentation gaps.
- **Where:** `lib/inbox/{reply-service,reply,reply-text,schema}.ts`, `components/inbox/{reply-composer,inbox-workspace}.tsx`, `lib/poll/optout-text.ts`, `lib/supabase/{poll,pg-errors}.ts`, `lib/api/error-copy.ts`, `lib/gmail/client.ts`, `app/api/engagement/route.ts`, tests, and the living docs. No migration in this round (the reply-token and reconciliation migrations came later). Typecheck, lint, **879 tests in 63 files**, and build pass; the fixes were committed at `56dc22d`.

## 2026-11-19 — Sequence detail and wizard refinements

- **Changed:** The wizard Preview stage's per-recipient subject/body editors save automatically (700 ms debounce, serialized so the newest draft is the last write, flushed when switching recipients or leaving the stage) instead of requiring Save/Cancel. **Reset to step** remains for an overridden email.
- **Changed:** The sequence detail has three tabs — Overview, Performance, Engagement. Steps moved onto Overview as a simple timeline (Opener/Follow-up labels, the template name when a step has one, and the wait before each step; no message content), and the separate `/sequences/[id]/steps` route was removed. The tab bar wraps instead of scrolling horizontally.
- **Changed:** Open- and reply-rate percentages are colored — 0% red, above 0% and under 50% amber, 50–99.99% Gatherer blue, 100% green — in the detail card and the all-sequences performance summary; counts (sends, enrollments, contacts) stay neutral.
- **Why:** Ben's review of the sequence screens on 2026-11-19.
- **Where:** `components/sequences/wizard/preview-stage.tsx`, `components/sequences/{sequence-tabs,sequence-steps,sequence-performance}.tsx`, `app/(app)/sequences/[id]/(detail)/page.tsx`, `lib/sequences/{format.ts,format.test.ts}`. `readStepContent` and `SequenceStepContent` were removed as dead code.

## 2026-11-19 — Beast Mode easter egg

- **Added:** Three taps on the Gatherer logo (rail, mobile header, or drawer) inside 700 ms flip the app into **Beast Mode**; three more taps revert to normal mode and stop the audio. The whole UI switches to a dark palette with every Gatherer-blue accent replaced by `#FF5F1F`, including the logo (an all-orange copy of the lockup) and the browser-tab favicon (swapped while active).
- **Added:** A floating (never full-screen, ≤56rem) muted video pop-up plays 18–38 s of the motivational-speech source, fading to black at the end; it removes itself when the video ends. The “Wins And Losses” audio is trimmed from 22.5 s to the end of the track at full volume from the first frame, with a 3-second fade out over its final seconds; it starts with the pop-up and keeps playing after the pop-up disappears, until the track ends or Beast Mode is toggled off.
- **Changed:** Rendered email bodies (Inbox thread, Steps preview) are inverted while Beast Mode is on — `filter: invert(1)` on the sandboxed frame, images re-inverted inside its own stylesheet, and a link color that is the exact inverse of `#FF5F1F` — so their white backgrounds go dark with the rest of the shell.
- **Why:** a personal easter egg; normal use is untouched — nothing appears until the triple tap, and the theme is applied client-side only.
- **Where:** `components/app-shell/beast-mode.tsx` (`useBeastMode`, `BeastModeProvider`/`useBeastModeActive`, `BeastModeVideo`), wiring in `components/app-shell/{app-shell,left-nav,logo}.tsx`, `components/common/email-body.tsx`, and the `.beast` token palette, utility overrides, and `.beast-invert` in `app/globals.css`. Assets: orange lockup `public/beast/gatherer-logo-beast.png`, favicon `public/beast/icon-beast.png`, video `public/beast/beast-video.mp4` (900 KB, 20 s, no audio track), audio `public/beast/beast-audio.mp3` (3.3 MB, 22.5 s → end of track). The People table's LinkedIn link now uses `text-brand` instead of a hard-coded `#229DC8` so it follows the accent. No migration. Typecheck, lint, 933 tests in 65 files, and build pass; not browser-tested on Ben's request.

## 2026-11-19 — M5 complete; M4 bare-“stop” reply defect found

- **Changed:** Completed M5's production verification. With two leads emailed earlier that day and not active, the sequence wizard showed “2 included · 2 warned · 0 blocked · 1 suppressed”; both warned rows read “Emailed in the last 30 days” and stayed selectable. **M5 is complete.**
- **Changed:** Verified M4's preflight-suppression branch live: a 2-step sequence sent step 1 to `benerickronfeld+m5preflight@gmail.com`, the address was added to suppression from Settings, and on resume preflight cancelled step 2 with `recipient_suppressed` and set the enrollment `stopped`.
- **Found:** The bare “stop” opt-out path is defective. A reply of “stop” was classified as a normal reply because Gmail appends the quoted thread to the snippet (“stop On Thu, … wrote: …”) and `BARE_STOP` in `lib/poll/optout-text.ts` requires the entire text to be “stop”. The enrollment became `replied` (sending stopped) but **no suppression** was added, so a future sequence could email the replier again. The matcher is fixed locally with quote stripping (`QUOTED_REPLY` in `lib/poll/optout-text.ts`) plus new tests; 848 tests, typecheck, and lint pass. Deploy and re-run the stop test; M4 remains in progress until then.
- **Why:** the stop keyword is an opt-out signal, and the never-email-unsubscribed invariant depends on suppressing the sender; the current behavior violates it for the most common Gmail reply shape.
- **Where:** `lib/poll/optout-text.ts`, `lib/gmail/classify.ts`, and the 2026-11-19 production run. The fix was committed at `56dc22d`; no migration. Zero residue: the three test sequences, their rows, three test leads, one suppression entry, and three archived tokens were removed; the minted session was revoked; settings stayed at 120/180s.

## 2026-11-19 — M4/M5 production verification: live 3-step send, stop-on-reply, bounce, opt-out

- **Changed:** Verified M4's live Gmail paths and M5's UI on the deployed app (`main` `bec4660`) with the Playwright MCP. A real 3-step sequence launched from `ben.e.kronfeld@gmail.com` to four test recipients: the control received all three steps (07:55:02Z, 08:07:01Z, 08:11:01Z; both blank-subject follow-ups reused the opener's Gmail thread id); a manual reply detected by the poll at 07:55:01Z set the enrollment `replied` and cancelled its next step; a delivered-footer unsubscribe clicked in a signed-out browser set `stopped`, added suppression, cancelled the next step, and wrote one deduped `unsubscribe` event; a deliberately invalid address produced a DSN classified at 08:05:01Z, setting `bounced`, adding suppression, and cancelling the next step. The 180–240s randomized gap (≈236–244s), proxy-flagged opens, Active → Finished table numbers against `messages`/`events`, pause/resume, locked edits, the re-enrollment block, preview override save/reset, the invalid-token page, unauthenticated 401s, the pixel GIF, and the 375px layout all passed.
- **Why:** the live send/reply/bounce and 3-step send were the last M4/M5 production evidence; M5 is now production-verified for its live paths.
- **Where:** production `https://gatherer-umber.vercel.app` at `main` `bec4660`; no app code, schema, or migration changed. Not live-induced and still unit-tested: the 429/5xx retry, the revoked-token pause, and the suppressed-recipient preflight branch. The 30-day warned audience bucket remains locally verified (2026-11-16), and M4 remains in progress on those unit-tested paths. Zero residue: the test sequence, its messages/enrollments/events, the two run-created leads, the two suppression entries, and the six archived tokens were removed; the minted session was revoked; settings were restored to 120/180s.

## 2026-11-19 — M6: Inbox and Engagement

- **Added:** The Inbox replaces its placeholder with a two-pane view: inbound replies (sender, sequence, relative time) filtered by sequence on the left, the live Gmail conversation on the right with a rich-text Reply composer underneath (the shared TipTap editor with the subject row and attribute inserter hidden; bold, italic, underline, lists, links, image/PDF uploads; the reply is sent as HTML with a plain-text alternative). Replies send from the mailbox that sent the original, into the same Gmail thread, with `threadId`, `In-Reply-To`, `References` and a single `Re: ` subject, and are recorded in `manual_replies`. They carry no tracking pixel, no opt-out footer, no daily-cap cost, and never touch `messages` or `enrollments`.
- **Added:** `lib/gmail/client.ts` `getThread` (`threads.get?format=full`) and the pure `lib/gmail/body.ts` MIME walk (first `text/html`, else `text/plain`). Email HTML renders in an `<iframe srcdoc>` with `sandbox="allow-same-origin allow-popups"` (never `allow-scripts`) and a `default-src 'none'` CSP, so remote images and scripts never load; a regex pass strips handlers and remote `src` as defence in depth.
- **Changed:** The sequence detail page has three tabs — **Overview** (sender mailbox, sending days, window, timezone, audience lists, current state, opt-out line, and a simple step timeline with the step label, template name, wait, and an email preview through the shared sandboxed `EmailBody`), **Performance** (nine stats: scheduled, sent, opened, open rate, sent to, replied, reply rate, active and total enrollments), and **Engagement**. Each tab is a real route (`/sequences/[id]`, `/performance`, `/engagement`) under a shared header; the “steps and settings are locked after launch” line is gone, replaced by the tab bar. The draft editor stays outside the tab group.
- **Added:** The Engagement tab lists **every** contact in the sequence — `Replied` (emerald), `Opened` (brand blue, `×N` when above one; proxy opens on tooltip), or `Not engaged` (gray) — with relative last activity, sorted replied → opened → none. It joins each enrollment to its `open`/`reply` events, so a contact with no activity still appears. There is no standalone Engagement page or nav item.
- **Added:** Owner-gated `GET /api/inbox`, `GET|POST /api/inbox/threads/:threadId[/reply]`, and `GET /api/engagement`; a `SequenceFilter` (URL parameter, server-side query) for the Inbox; `components/ui/textarea.tsx`; `lib/format/relative-time.ts`.
- **Changed:** `getPollContext` also adds `manual_replies.gmail_message_id` (last 60 days) to `ownMessageIds`, so a reply sent from the Inbox can never be classified as inbound even if the `SENT` label is missing. `DataError` gains `thread_not_found` (404) and `reply_send_failed` (502).
- **Fixed:** In `sendReply`, only the Gmail send counts as failure. A `manual_replies` insert that fails after Gmail has accepted the message is logged and swallowed, so the composer cannot report a failed send and invite a duplicate reply.
- **Why:** Replies already stopped sequences and opens were already recorded; there was no way to read or answer them inside Gatherer. This is the M6 surface Ben uses daily.
- **Where:** `lib/gmail/{client,body}.ts`, `lib/inbox/**`, `lib/engagement/**`, `lib/supabase/{inbox,engagement,poll,pg-errors}.ts`, `app/api/{inbox,engagement}/**`, `app/(app)/sequences/inbox/**`, `app/(app)/sequences/[id]/(detail)/**`, `components/inbox/**`, `components/common/email-body.tsx`, `components/sequences/{sequence-header,sequence-tabs,sequence-steps,sequence-engagement,sequence-filter}.tsx`, `components/app-shell/nav-config.ts`, `components/ui/textarea.tsx`, `lib/format/relative-time.ts`, `lib/supabase/sequences.ts` (`listSequenceOptions`, `readStepContent`), `lib/supabase/engagement.ts` (`listSequenceContacts`), `lib/engagement/{aggregate,contacts.test}.ts`, `lib/api/error-copy.ts`. No migration: the existing `events(type, occurred_at desc)` and `events(enrollment_id, occurred_at desc)` indexes cover the reads. 859 tests in 62 files; not deployed or production-verified.

## 2026-11-19 — Added `/production-verification`

- **Added:** `.claude/commands/production-verification.md`. The command picks the newest merged milestone that is not yet production-verified, or the oldest merged milestone still needing production evidence, and tests it on the deployed Vercel app with the Playwright MCP. It authenticates through the owner session, classifies each milestone criterion as safe, live-send, time-based, or external, records PASS / FAIL / DEFERRED, and cleans up every fixture it created with zero residue.
- **Changed:** A passing run records the evidence in `project_status.md` (criteria rows, milestone status, snapshot, next actions), `changelog.md`, and `CLAUDE.md` through the `/change-docs` workflow. A failed run leaves the docs untouched. A milestone is never marked Complete while any criterion is deferred.
- **Why:** "Done" means verified on the deployed app, and the prior production runs were ad hoc. This gives one repeatable, safe procedure that cannot send email, touch secrets, alter real records, or reconnect a mailbox without explicit opt-in.
- **Where:** `.claude/commands/production-verification.md`; the slash-command table in `Core Documentation/CLAUDE.md` and the tooling list in `project_status.md`. Run `/reload-skills` so the current session sees the command. No app code, schema, or migration changed.

## 2026-11-19 — LinkedIn import becomes its own Import lead / Import company action

- **Changed:** The LinkedIn prefill feature is now defined as a separate **Import lead** / **Import company** action on the People and Companies pages, instead of an **Auto-fill** button inside the Add lead / Add company dialogs. The import dialog takes one LinkedIn URL, runs the same one-search Tavily + grounded DeepSeek extraction (plus the Hunter email lookup for people), then opens the corresponding Add form prefilled for review. The list selection and every field stay editable, and nothing is saved until the explicit Add click. Manual Add entry is unchanged.
- **Why:** Ben wants importing a LinkedIn profile or company to be its own entry point rather than a control inside the Add dialog.
- **Where:** spec §1.5 (People, Companies), §1.6 M7 (now "Finder and LinkedIn import"), §2.4 (`POST /api/leads/import` and `POST /api/companies/import`, replacing the `/autofill` paths), §2.6–§2.9; milestone labels in `README.md`, `architecture.md`, `project_status.md`, and `CLAUDE.md`. Docs only — no code, schema, or migration change.

## 2026-11-19 — Merged the delete actions, preview editing, and review-workflow split into `main`

- **Changed:** `split-code-review-from-git-main-2026-11-19-020353` was merged with `--no-ff` at `b4ebb5b`. It brings sequence deletion in any status (with delivered opt-out tokens archived in `optout_tokens`), lead deletion unless in a draft or active sequence, inline per-recipient editing in the wizard Preview stage, and the workflow split: `/git-main` no longer runs a reviewer, and `/review-branch` is the standalone read-only review.
- **Why:** the branch passed the mandatory reviewer pass on the feature work (no blockers, no High) before the workflow split was committed; the split itself is command-and-docs only.
- **Where:** `main` at `b4ebb5b`. Migrations `20261119020000`, `20261119100000`, and `20261119110000` are applied to the linked project. Lint, typecheck, **731 tests in 56 files**, and build pass. The branches `split-code-review-from-git-main-2026-11-19-020353` and `m5-delete-actions-and-preview-2026-11-19-011253` are kept. **Not deployed and not production-verified**; the live 3-step send remains the M4/M5 sign-off.

## 2026-11-19 — Split the code review out of `/git-main`

- **Changed:** `/git-main` no longer spawns the `feature-dev:code-reviewer` subagent. It still reads the branch diff and applies the blocking checklist itself, runs `lint`/`typecheck`/`test`/`build`, and merges only on a clean review, so a run costs one review pass instead of waiting for a second agent.
- **Added:** `/review-branch` (`.claude/commands/review-branch.md`) is the standalone, read-only reviewer. It reviews the named branch, the checked-out branch, or the newest unmerged branch against `origin/main`, combines its own reading with a `feature-dev:code-reviewer` pass, and reports findings by severity with `file:line`. It never stages, commits, merges, or edits.
- **Why:** Ben asked that the reviewer not run again inside every `/git-main` attempt.
- **Where:** `.claude/commands/git-main.md`, `.claude/commands/review-branch.md`, and the slash-command table in `Core Documentation/CLAUDE.md`. After adding the command, run `/reload-skills` so the session sees it.

## 2026-11-19 — Edit preview emails in place

- **Changed:** In the wizard's Preview stage, each step card is now an editable email composer. Clicking the subject line or the body edits that recipient's message directly, so the **Edit for {first name}** button is gone. **Save** appears once the draft differs from the rendered email, **Cancel** discards the draft, and **Reset to step** still removes the override. The **Edited for {name}**, unresolved-attribute, and template/custom badges remain.
- **Changed:** The sandboxed iframe preview and its font collection were removed. The composer shows the same rendered subject and HTML body (attributes already resolved for the selected lead). An emptied body is saved as null and falls back to the step body; an untouched inherited subject still saves as null so a subjectless follow-up keeps replying in-thread.
- **Why:** Ben asked for editing to start by clicking the subject or body rather than pressing a separate edit button.
- **Where:** `components/sequences/wizard/preview-stage.tsx`; removed `lib/sequences/preview-document.ts` and `lib/sequences/preview-document.test.ts`. Typecheck, lint, **731 tests in 56 files**, and build pass; not browser- or production-verified.

## 2026-11-19 — Deleting a lead depends on sequence status, not on having been enrolled

- **Changed:** A contact in the People table can be deleted unless it is in a draft or active sequence. Previously any `enrollments` row blocked the delete — including one in a sequence that finished — because `enrollments.lead_id` was `NOT NULL` with no `ON DELETE` action, so the foreign key refused the delete.
- **Changed:** `enrollments.lead_id` is now nullable with `on delete set null`, and a `BEFORE DELETE` trigger (`guard_lead_delete`) refuses the delete only while the lead has an enrollment in a non-completed sequence, or is still in a non-completed sequence's saved audience snapshot (`sequences.audience_lead_ids` — a draft whose audience keeps a deleted id could not launch, since the wizard cannot deselect it). A completed sequence's enrollment, messages, and events survive with `lead_id` cleared, so its sent/reply/open metrics do not change.
- **Changed:** The refusal is reported as the existing `lead_in_enrollments` 409, with copy updated in the single-delete route, the friendly error map, and the bulk-delete result line: "This lead is in a draft or active sequence and cannot be deleted."
- **Where:** `supabase/migrations/20261119100000_lead_delete_when_sequences_finished.sql` (**applied to the linked project on 2026-11-19**; behavior verified there in a rolled-back transaction), `lib/supabase/pg-errors.ts` (`isLeadDeleteBlocked`), `lib/supabase/leads.ts` (`deleteLead`), `app/api/leads/[id]/route.ts`, `lib/api/error-copy.ts`, `components/leads/leads-workspace.tsx`, and tests in `lib/supabase/pg-errors.test.ts` / `lib/api/error-copy.test.ts`.

## 2026-11-19 — Keep unsubscribe links working after a sequence is deleted

- **Fixed:** Deleting a sequence removes the `messages` rows that back its delivered `/u/<token>` links, so a recipient clicking Unsubscribe afterwards saw an invalid-link page and was never suppressed — breaking the "never email someone who unsubscribed" invariant if that contact was later re-enrolled. `delete_sequence()` now archives the token and recipient of every sent message into the new owner-selectable `optout_tokens` table before deleting the rows; `getOptOutTarget` prefers the live message and falls back to the archive, which adds suppression and records one deduplicated `unsubscribe` event (`source_message_id = optout:token:<token>`). There is no enrollment left to stop in that case. Migration `20261119110000_optout_token_fallback.sql` (table + `delete_sequence` replacement), **applied to the linked project on 2026-11-19**.
- **Fixed:** In the wizard Preview stage, **Reset to step** then typing before the refetch returned could snap the composer back to the stale pre-reset render and lose the typed text; a draft-change flag now cancels the pending adoption, so typing after the reset survives.
- **Fixed:** Deleting from the detail page now calls `router.refresh()` after navigating, so the 30-second dynamic route cache cannot show the deleted row.
- **Why:** found by the mandatory `/git-main` reviewer, which blocked the merge on the unsubscribe-link break.
- **Where:** `supabase/migrations/20261119110000_optout_token_fallback.sql`, `lib/supabase/optout.ts`, `components/sequences/wizard/preview-stage.tsx`, `components/sequences/sequence-detail.tsx`. Typecheck, lint, and **731 tests in 56 files** pass. A seeded check on the linked project passed 6/6 with zero residue: a sent message's token was archived on deletion, the archived `/u/<token>` page rendered the recipient's address instead of "not valid", and an unknown token still read invalid.

## 2026-11-19 — Delete a sequence in any status

- **Added:** The all-sequences actions menu and the detail page offer **Delete** for drafts, active (running or paused), and finished sequences. Deleting an active sequence pauses it and removes it with its enrollments, messages, events, per-recipient overrides, and steps in one transaction; the confirmation says what will be lost. A claimed send in flight is refused with `sequence_send_in_flight` (409, "This sequence is sending an email right now. Try again in a minute.").
- **Why:** Ben asked for a delete action; previously only drafts could be deleted, so a stopped or finished sequence could not be removed at all.
- **Where:** `supabase/migrations/20261119020000_delete_sequence.sql` (service-role-only `delete_sequence()`, **applied to the linked project on 2026-11-19**), `lib/supabase/sequences.ts` (`deleteSequence` replaces `deleteDraftSequence`), `app/api/sequences/[id]/route.ts`, `lib/sequences/delete.ts` (confirmation copy), `components/sequences/{sequence-columns,sequences-workspace,sequence-detail}.tsx`, and the error-code plumbing (`sequence_send_in_flight`). Typecheck, lint, **731 tests in 56 files**, and build pass. A seeded database check on the linked project passed 12/12: the in-flight refusal (`sequence_send_in_flight`, sequence survives), the full active-sequence delete (sequence, steps, enrollments, overrides, messages, and events gone), `sequence_not_found` on a missing id, and draft deletion — with zero residue. The UI change is not yet browser-verified.

## 2026-11-19 — Merged M5 (Sequences UI) into `main`

- **Changed:** `milestone-5-sequences-ui-2026-11-16-001056` (tip `95bc5b6`, eight commits ahead of `main` at `3bfdb72`) was merged with `--no-ff` at `a7fd6a9`. The merge brings the all-sequences table, the four-stage wizard, the detail and draft-edit pages, the public opt-out page, company tag colors, optional template subjects, drag-and-drop ordering, and every pre-merge review fix, including the atomic step replace and the save-id idempotency key (migrations through `20261119010000_step_save_idempotency.sql`, already applied to the linked project).
- **Why:** the mandatory `/git-main` reviewer pass returned no blockers and no High findings, and the four latest fixes were confirmed against the code.
- **Where:** `main` at `a7fd6a9`. Lint, typecheck, **731 tests in 56 files**, and build passed on the branch before the merge. The branch is kept locally and on `origin`. **Not deployed and not production-verified**; the deployed-app checks and the live 3-step send sign-off remain.

## 2026-11-19 — Idempotent step saves keyed by a save id

- **Fixed:** `replace_sequence_steps()` now accepts `p_step_save_id uuid` and records it in the new nullable `sequences.last_step_save_id`; the override remap runs only when the incoming save id differs from the stored one (and the step count still matches the stale-snapshot guard). This closes the count-only guard's false positive: a remove-one/add-one edit keeps the step count equal, so a retried save — a lost response, or the post-commit `readSteps` failing — previously re-ran the remap and shifted the overrides twice. The wizard generates one id per batch of unsaved edits, reuses it on retries, and replaces it after a successful save. Migration `20261119010000_step_save_idempotency.sql`, **applied to the linked project on 2026-11-19**.
- **Fixed:** A failed steps save now freezes its payload. The Email-content controls lock (mode buttons, template picker, day inputs, Remove, Add follow-up, and both composers), the footer button becomes **Retry save**, and the retry re-sends exactly the same steps, removals, count, and save id. This closes the residual lifecycle gap: if a save committed but its response was lost, further edits could previously extend the removal list under the same id and be silently skipped on retry, leaving an override on the wrong step.
- **Changed:** The steps PUT returns the saved step count instead of re-reading the rows, removing the only post-commit server failure path. The schema now requires `step_save_id` whenever `removed_positions` is non-empty (fail closed for stale clients). A repeated opt-out on an already-stopped/completed enrollment re-cancels its remaining scheduled messages (idempotent), so a retry after a partial failure clears them.
- **Fixed:** A template step whose body override is emptied no longer saves a contentless body. TipTap serializes an empty editor as `<p></p>`, which passed the step schema and RPC for template steps and then failed every send at render time with `empty_body`, stopping the enrollment. The content stage now stores an emptied template body as null (falling back to the template), and `sequenceStepInputSchema` rejects a template step whose present body override has no visible text or image.
- **Fixed:** After an unknown step-save outcome (any status other than the definite 400/401/403/404/409 rejections), the stage stays locked; a 408 or proxy error no longer unlocks and regenerates the save id. A backward stage-tab click is ignored while an audience/content/launch request is pending, so a successful save cannot yank the user out of a stage they navigated to.
- **Changed:** Corrected the retry claim in the atomic step-replacement note: the step count is a stale-tab guard; the save id is the idempotency key.
- **Why:** the final pre-merge review showed a count comparison cannot distinguish "already applied" from a different snapshot with the same length, that a retried, mutated payload could reuse the id, and that an emptied template body could kill a sequence at send time.
- **Where:** `supabase/migrations/20261119010000_step_save_idempotency.sql`, `lib/supabase/{sequences,optout,templates}.ts`, `lib/sequences/schema.ts`, `app/api/sequences/[id]/steps/route.ts`, `components/sequences/wizard/{sequence-wizard,content-stage}.tsx`, `components/templates/template-composer.tsx`, and `lib/sequences/schema.test.ts`. Typecheck, lint, **731 tests in 56 files**, and build pass. Verified in the browser by intercepting a steps PUT so the server committed but the client saw a 500: the Content stage locked, and Retry save re-sent the same payload; the surviving override stayed on its correct step with no second remap. The steps API returns 400 for a template body override of `<p></p>` and 200 for one with visible text.

## 2026-11-19 — Atomic step replacement and a longer override subject

- **Fixed:** Step replacement and per-recipient override remapping now run in one transaction. `replace_sequence_steps()` gained `p_removed_positions` and `p_step_count_before`; it swaps the steps, calls `remap_sequence_step_overrides()` only when the current step count still matches, and deletes overrides past the new end. This closes the window where a failed remap left the steps saved while the retry guard skipped recovery, which could leave an override attached to the wrong step. The `(uuid, jsonb)` overload is dropped; the new signature keeps the same service-role-only access. Migration `20261119000000_atomic_step_replace.sql`, **applied to the linked project on 2026-11-19**.
- **Fixed:** A per-recipient override subject may now be up to 250 characters (`OVERRIDE_SUBJECT_MAX`), matching the renderer's cap, so an inherited rendered subject longer than 200 can be saved. The preview editor's composer uses the same limit.
- **Why:** the second pre-merge review found the remap was not atomic with the step replace and that a valid inherited subject could be rejected by the 200-character override cap.
- **Where:** `lib/supabase/sequences.ts`, `lib/sequences/schema.ts`, `components/templates/template-composer.tsx`, `components/sequences/wizard/preview-stage.tsx`, migration `20261119000000_atomic_step_replace.sql`, and `lib/sequences/recipient-override-schema.test.ts`. Typecheck, lint, **728 tests in 56 files**, and build pass; the atomic path was verified through the steps API (a middle-step removal moved the surviving override, and a retried save did not shift it again) and the 250/251-character boundary through the overrides API.

## 2026-11-18 — Review fixes: preview edits, overrides, and launch guards

- **Fixed:** In the wizard's Preview stage, each card is now keyed by recipient + step. Previously the card was keyed only by step, so switching the active recipient while an edit was open kept the old draft; saving then wrote that draft against the newly selected lead, giving one recipient another's personalized subject/body. Switching recipients now remounts the card and discards an unsaved edit.
- **Fixed:** Removing a middle follow-up no longer leaves per-recipient overrides on the wrong step. The wizard tracks its step removals and sends `removed_positions` with `step_count_before` on the steps PUT; `replaceSequenceSteps` calls the service-role-only `remap_sequence_step_overrides()` before the trailing cleanup, deleting the removed step's overrides and shifting each surviving override down with its step. The saved-count check is a stale-tab guard; the later save-id migration (`20261119010000`) makes retries idempotent.
- **Fixed:** Editing a blank-subject follow-up in Preview no longer turns the reply into a new thread. The preview payloads carry `has_subject_source`, and `overrideSubjectForSave` stores an untouched inherited subject as null; a subject the user actually writes still starts a new thread by choice.
- **Fixed:** The opener's subject is checked server-side (`assertOpenerSubject`) on both step save and launch, so a step-0 template whose subject is missing or was cleared later fails with `invalid_steps` (400) instead of every send failing and stopping enrollments.
- **Fixed:** A reconciled ambiguous send can persist a blank rendered subject; a later threaded follow-up now falls back to the newest non-blank subject in the enrollment (`getLatestSentSubjectWithText`) instead of failing as `thread_anchor_missing`.
- **Fixed:** `launch_sequence()` raises `no_eligible_leads` and rolls back when every requested lead was skipped as already active, instead of activating a sequence with zero enrollments and no edit/delete path.
- **Fixed:** `DELETE /api/sequences/:id/overrides` rejects a missing `step_position` (it was coerced to 0 and deleted the opener's override); a partial window PATCH is validated against the stored row and returns 400 instead of a check-constraint 500; the public opt-out page catches lookup failures and has an error boundary; `/sequences` gained loading and error boundaries.
- **Applied:** `20261118240000_settings_send_window.sql`, `20261118250000_remap_step_overrides.sql`, and `20261118260000_launch_requires_enrollments.sql` to the linked project on 2026-11-18.
- **Where:** `components/sequences/wizard/{preview-stage,sequence-wizard}.tsx`, `lib/sequences/{schema,types,overrides}.ts`, `lib/supabase/{sequences,messages}.ts`, `lib/engine/send.ts`, `app/api/sequences/[id]/{route,steps,overrides,preview}/route.ts`, `app/u/[token]/{page,error}.tsx`, `app/(app)/sequences/{loading,error}.tsx`, and the three migrations. Typecheck, lint, **727 tests in 56 files**, and build pass; the remap and the launch guard were verified against throwaway data and the RPC, and every affected page returns 200. An authenticated Playwright run against a production build (2026-11-19) also exercised the sequences table and status colors, blank-subject template create/list/edit with no Cancel, the tag color menu, the wizard (subjectless opener blocked; subjectless follow-ups preview with inherited subjects), switching recipients mid-edit (the draft is discarded), an untouched inherited subject saved as null, middle-step removal remapping an override from position 2 to 1, the three 400 guards, and the opt-out page.

## 2026-11-18 — Settings default send window and setting descriptions

- **Added:** Settings > Defaults gains a sending-window section — ISO weekday checkboxes, start time, and end time — that becomes the prefill for wizard stage 4 on a new sequence; an existing sequence keeps its own window. Migration `20261118240000_settings_send_window.sql` adds `settings.default_window_days` (default `{1,2,3,4,5}`), `default_window_start` (09:00), and `default_window_end` (17:00) with non-empty/1–7 day and start-before-end checks; **applied to the linked project on 2026-11-18**.
- **Changed:** Every setting on the Defaults form shows a one-line description between its name and its control (timezone, days, start, end, default daily cap, minimum and maximum gap).
- **Changed:** The time-of-day and window-day validators moved into `lib/settings/schema.ts` (`WINDOW_DAYS`, `timeOfDaySchema`, `windowDaysSchema`, `isTimeOrderValid`) and `lib/sequences/schema.ts` imports them, so Settings and sequences share one rule.
- **Why:** Ben asked for the wizard's email-sequencing timeframe to have a Settings default and for descriptor lines under each setting.
- **Where:** `lib/settings/schema.ts` + test, `lib/sequences/schema.ts`, `lib/supabase/settings.ts`, `app/api/settings/route.ts`, `components/settings/defaults-form.tsx`, `components/sequences/wizard/sequence-wizard.tsx`, `app/(app)/sequences/new/page.tsx`, `app/(app)/sequences/[id]/edit/page.tsx`, and the new migration. Typecheck, lint, **720 tests in 56 files**, and build pass; no browser run.

## 2026-11-18 — Template editor drops the Cancel button

- **Changed:** The template editor's header no longer has a **Cancel** button. The back arrow in the upper-left already returns to the Templates list, so the two controls were redundant; Delete (edit mode) and Save remain.
- **Why:** Ben: Cancel duplicates the back arrow.
- **Where:** `components/templates/template-editor.tsx`. No API, schema, or migration change. Typecheck, lint, and the full test suite pass; the edit page was checked to render Save/Delete and no Cancel.

## 2026-11-18 — Templates may omit the subject

- **Changed:** The template editor no longer requires a subject. A blank subject is stored as NULL, and a template without one is meant for follow-up steps that reply in the previous email's thread — the send path already treats a blank subject exactly like a blank custom follow-up (reuses the anchor's rendered subject and Gmail thread). When present, the subject still has to be a single line under 200 characters. `20261118220000_templates_optional_subject.sql` drops the `NOT NULL` and adds a `btrim(subject) <> ''` check; applied to the linked project.
- **Changed:** The Templates list shows the subject under the name as before, and now shows the body's visible text (`templateBodyText`) when the template has no subject (an `—` when the body is image-only). The sequence wizard's template picker labels a subjectless template "— No subject".
- **Changed:** `validateSteps` now takes an optional template-id → subject map: a subjectless template is rejected only as the opener ("The opener needs a subject. Choose a template with a subject or write one."); as a follow-up it is valid, and a written subject override still satisfies the opener.
- **Where:** `lib/templates/{schema,types}.ts`, `lib/supabase/templates.ts`, `lib/sequences/steps.ts`, `components/sequences/wizard/{sequence-wizard,content-stage}.tsx`, `components/templates/templates-workspace.tsx`, migration `20261118220000_templates_optional_subject.sql`, and `lib/templates/schema.test.ts` / `lib/sequences/steps.test.ts`. Typecheck, lint, build, and **718 tests in 56 files** pass locally; a blank-subject template was created, seen on the list with its body text, and deleted through the API.

## 2026-11-18 — People/Companies tabs size to their labels

- **Changed:** The Leads People/Companies segmented control now sizes each tab to its label plus the same 10px side padding, so the Companies rectangle is wider than People's instead of both being equal halves. The white pill is measured from the active tab and transitions its position and width over 200ms (`prefers-reduced-motion` disables it); the gray control hugs its tabs.
- **Why:** Ben asked for identical margins around both labels and a wider Companies rectangle to fit its longer word.
- **Where:** `components/app-shell/sub-nav.tsx`. No API, schema, or migration change. Typecheck, lint, the full test suite, and build pass.

## 2026-11-18 — Add-form auto-fill specified from LinkedIn

- **Added:** Spec-only product definition for auto-fill in the Add lead and Add company dialogs. Pasting a LinkedIn profile or company URL and clicking **Auto-fill** runs one Tavily search seeded by that URL plus a grounded DeepSeek extraction to fill the dialog's remaining fields (lead: full name, company, job title; company: name, website, location, size). The lead form also calls the Hunter Email Finder with the extracted name and company (domain when known) and prefills the email only for `valid`/`accept_all`, showing the status. Nothing is saved without the explicit Add click, ungrounded fields stay blank, and LinkedIn is never fetched or scraped.
- **Why:** Ben asked whether auto-fill was in the product specs; it was not.
- **Where:** spec §1.5 (People and Companies), §1.6 M7 (now "Finder and add-form auto-fill"), §2.4 (`POST /api/leads/autofill`, `POST /api/companies/autofill`), §2.6, §2.7, §2.8, §2.9; milestone labels in README, `architecture.md`, and `project_status.md`. No code or schema change.

## 2026-11-18 — Company tag colors

- **Added:** Company tags are color-coded with the folder/list rainbow palette. A stored `tags.color` wins and null falls back to the same deterministic id-hash color folders use, so every tag renders a stable color without a write. Badge classes are static strings in `lib/tags/color.ts`, and applied badges appear in the table cell, the popover, and the suggestion list (as a dot). Migration `20261118210000_tag_colors_and_lead_tags.sql` adds nullable `tags.color` with a palette check; it is applied to the linked project.
- **Added:** Each applied tag in the editor has a "…" menu that opens the color list — Automatic plus the eleven palette entries. Picking one sends `PATCH /api/tags/:id` `{ color }` and refreshes; "Automatic" sends null. The menu mirrors the sidebar folder color picker.
- **Removed:** A People tags column was added the same day and then removed at Ben's request, together with the lead-tag API and lead-row tag hydration. The migration's `lead_tags` table remains in the database but is unused; no code reads or writes it.
- **Where:** `lib/tags/{types,color,schema}.ts`, `lib/supabase/{tags,companies}.ts`, `app/api/tags/[id]/route.ts`, `components/tags/tags-cell.tsx` (replaces `CompanyTagsCell`), `components/companies/*`, and migration `20261118210000_tag_colors_and_lead_tags.sql`. Tag schemas were consolidated in `lib/tags/schema.ts` with re-exports from `lib/companies/schema.ts`. Typecheck, lint, build, and **712 tests in 56 files** pass locally; the color/attach/detach flow was verified against the running app.

## 2026-11-18 — Threaded follow-ups, custom-content restore, and composer uploads

- **Added:** A follow-up step whose custom subject is left blank now replies in the Gmail thread of the enrollment's most recent sent email, reusing that email's rendered subject; it passes the anchor's `thread_id` to `sendMessage` and its RFC 822 Message-ID as `In-Reply-To`/`References`. A follow-up with its own subject, and every opener, still starts a new thread. The decision is the pure `lib/engine/thread.ts` (`hasSubjectSource`, `resolveThreadPlan`); a blank subject with no usable anchor fails the message as `thread_anchor_missing` and stops the enrollment. The wizard shows the placeholder "Leave blank to reply in your most recent email's thread" on custom follow-up steps. Blank subjects are allowed for custom follow-ups in `sequenceStepInputSchema`, `validateSteps`, and `replace_sequence_steps()` (new function-replacement migration `20261118140000_m5_thread_followups.sql`, applied 2026-11-18); the opener and all non-custom steps still require a subject, and the preview reuses each lead's previous rendered subject.
- **Fixed:** Switching a step from Custom to Template and back to Custom no longer leaves the template's subject/body in the composer. `lib/sequences/step-mode-memory.ts` remembers each step's own custom content in a client-only ref (aligned on add/remove) and restores it; edits made while in template mode never overwrite it.
- **Added:** The composer's image/file dialog can upload from the computer instead of requiring a hosted URL. Images insert inline; PNG, JPEG, GIF, WebP, and PDF up to 10 MB are accepted, and a PDF inserts as a link labeled with its sanitized file name. `POST /api/uploads` is owner-gated, validates metadata, and returns a Supabase signed upload URL for a random path; the browser sends the bytes straight to Storage with the public anon key, so the service-role key never reaches the client and Vercel's request-body cap does not apply. Migration `20261118150000_email_attachments_bucket.sql` creates the public `email-attachments` bucket with the same MIME and size limits (applied 2026-11-18).
- **Why:** Ben asked for blank follow-up subjects to thread (with a placeholder making it apparent), for template text to clear when switching back to Custom, and for uploads from the computer.
- **Where:** `lib/engine/{thread,send}.ts`, `lib/sequences/{schema,steps,step-mode-memory}.ts`, `lib/uploads/{schema,client}.ts`, `app/api/uploads/route.ts`, `app/api/sequences/[id]/preview/route.ts`, `components/sequences/wizard/{content-stage,sequence-wizard}.tsx`, `components/templates/template-composer.tsx`, and the two 2026-11-18 migrations. Typecheck, lint, build, and **703 tests in 54 files** passed locally; both 2026-11-18 migrations are applied to the linked project.

## 2026-11-18 — Status tags follow one lifecycle color language

- **Changed:** Every status/timeline pill now uses the same colors: amber/yellow means not started, Gatherer blue means underway, green means finished. Sequence **Draft** is amber (was gray), **Active** stays brand blue, **Paused** keeps a quieter blue from the same family (was amber), and **Finished** is emerald (was gray); the wizard header's **Draft** pill is amber too. Mailbox **Active** is brand blue (was emerald, since green now means finished), Paused stays amber, Disconnected stays gray. Lead sending status: **Active** brand blue (was black), **Replied** and **Completed** green, and **Not enrolled** / **Bounced** / **Stopped** neutral gray. The all-sequences progression bar fills brand blue while underway and emerald once the sequence is complete.
- **Why:** Ben: lifecycle state should read at a glance — yellow = draft, blue = in progress, green = done.
- **Where:** `components/sequences/sequence-status-badge.tsx`, `components/sequences/sequence-progression.tsx`, `components/sequences/wizard/sequence-wizard.tsx`, `components/settings/status-badge.tsx`, `components/leads/lead-columns.tsx`. No schema, API, or migration change.

## 2026-11-18 — Templates list shows newest first

- **Changed:** `listTemplates()` now orders by `created_at desc nulls last, id desc` instead of `name, id`, so the Templates page (and the wizard's template picker) lists the newest template at the top. Creating a template already redirects to the list with `router.refresh()`, so the new one appears immediately in first position; templates with a null `created_at` sort last.
- **Why:** Ben: a new template should automatically go to the top of the templates page.
- **Where:** `lib/supabase/templates.ts`, `Core Documentation/{CLAUDE.md,architecture.md}`. No schema, API, or migration change.

## 2026-11-18 — One active sequence per contact restored

- **Changed:** Reverted the same-day overlap rule. A contact already in an active sequence is Blocked again in the wizard's Audience stage and cannot be selected; the launch confirmation, its 409 `active_enrollment_conflict` response, and the `confirm_active_enrollment` request field are gone.
- **Added:** `20261118230000_restore_single_active_enrollment.sql` recreates the `one_active_enrollment_per_lead` partial unique index and restores `launch_sequence()` to skip any lead with an active enrollment anywhere (reported in `blocked_lead_ids`). No duplicate active enrollments existed, and it was applied to the linked project on 2026-11-18.
- **Why:** Ben reversed the earlier "let both sequences run" decision.
- **Where:** the restore migration, `lib/sequences/{audience,schema}.ts`, `app/api/sequences/[id]/launch/route.ts`, `components/sequences/wizard/sequence-wizard.tsx`, `lib/api/error-copy.ts`, their tests, spec §1.5/§1.6/§2.3, `architecture.md`, `project_status.md`, and `Core Documentation/CLAUDE.md`.

## 2026-11-18 — Lead heat score planned for a later version

- **Added:** Spec §1.7 records a planned V1 lead heat score: a new People-table column with a 1–10 "how close am I" score drawn as a fire icon that grows with it. The score is dynamic and replies raise it. It is a relationship signal only and never changes sequence eligibility, suppression, or who can be emailed. Starting value, reply weight, decay, whether opens count, manual override, and derived-vs-stored are left as open questions. `project_status.md` lists it as not scheduled and outside M0–M9.
- **Why:** Ben asked to capture the feature now and build it in a later version.
- **Where:** `Core Documentation/gatherer-project-spec.md` §1.7, `Core Documentation/project_status.md`. No code, schema, or migration change.

## 2026-11-18 — Overlapping sequences allowed, with a launch confirmation

- **Changed:** A contact already in an active sequence is no longer blocked from a new sequence's audience. The wizard shows them in the amber Warning group ("Already in an active sequence") and lets them be selected, and Launch asks for confirmation — "N selected contacts are already in an active sequence. They will receive emails from this sequence too." — before anything is enrolled. Confirming re-sends the launch with `confirm_active_enrollment: true`; until then the route answers 409 `active_enrollment_conflict`, checked live so a contact who joined a sequence after the wizard loaded still triggers it.
- **Changed:** Migration `20261118200000_parallel_active_enrollments.sql` drops the `one_active_enrollment_per_lead` partial unique index (the M5 `enrollments_lead_id_idx` keeps the lookups covered) and replaces `launch_sequence()` so it enrolls the explicit snapshot even when the lead is active elsewhere, skipping only a duplicate active enrollment in the same sequence. `blocked_lead_ids` now only reports leads that failed to enroll.
- **Consequence (Ben's choice):** a reply stops only the enrollment whose thread it answered, so a contact can reply to one sequence while another keeps sending. Unsubscribe and bounce still add global suppression, which preflight checks before every send, so those stop every sequence for that address. The spec's "a lead cannot be in two active sequences" criterion and the §2.3 unique-index reference were replaced accordingly.
- **Applied:** `20261118200000_parallel_active_enrollments.sql` to the linked project on 2026-11-18, together with `20261118140000_m5_thread_followups.sql`, `20261118150000_email_attachments_bucket.sql`, and `20261118210000_tag_colors_and_lead_tags.sql` (renumbered from a duplicate `20261118140000` version created concurrently). `20261116150000_remove_sequence_category.sql` was applied as well; no migration is pending.
- **Where:** `supabase/migrations/20261118200000_parallel_active_enrollments.sql`, `lib/sequences/{audience,schema}.ts`, `app/api/sequences/[id]/launch/route.ts`, `components/sequences/wizard/sequence-wizard.tsx`, `lib/api/error-copy.ts`, their tests, spec §1.5/§1.6/§2.3, and `Core Documentation/CLAUDE.md`.

## 2026-11-18 — Progression bar fills when a sequence ends early

- **Fixed:** When a contact replies (or bounces, unsubscribes, or is stopped), that enrollment's remaining messages are cancelled and never counted, so the trailing steps have no messages. The all-sequences progression bar filled only segments that had messages, so a finished sequence stopped partway across the line even though the Status column already read Finished. The bar now fills every segment whenever the sequence's `complete` flag is set (every created message sent), while a run that is still in flight keeps its per-section `sent / (sent + scheduled)` fill.
- **Why:** Ben: a reply should move the sequence's progression to the end, not leave it mid-line.
- **Where:** `lib/sequences/progression.ts` (new pure `progressionSegments`), `components/sequences/sequence-progression.tsx`, `lib/sequences/progression.test.ts`. No schema, API, or migration change.

## 2026-11-18 — Drag-and-drop ordering for the sidebar and audience tables

- **Added:** Sidebar reordering for folders and lists. Dragging a folder or list row itself moves folders within their audience and lists within their folder or Unfiled group. The rows reorder live as the pointer crosses them, and a full-opacity copy of the dragged row follows the pointer above the page, so the row itself reads as being carried; the moving row keeps a subtle ring. Rows that shift slide vertically over 200 ms with an ease-out curve, skipped under `prefers-reduced-motion`. There is no handle, icon, or extra control; the sidebar looks exactly as before. Migration `20261118120000_nav_reorder_positions.sql` adds nullable `folders.position` and `lists.position` and the service-role-only `reorder_folders(type, ids)` / `reorder_lists(type, folder_id, ids)` functions, which validate that the submitted ids are exactly the current siblings and write `0..n-1` under a row lock. `POST /api/folders/reorder` and `POST /api/lists/reorder` expose them. `groupListTree` and both repositories order by `position asc nulls last, name asc`, so untouched data keeps its alphabetical order.
- **Added:** Per-list row reordering in the People and Companies tables. Dragging a row itself moves it: the table reorders live while the pointer is down, a full-opacity copy of the row follows the pointer above the page, and rows that shift animate with the same 200 ms vertical slide. No column, handle, or icon is added, so the table looks exactly as before. The client posts `{ moved_id, before_id }` or `{ moved_id, after_id }` to `POST /api/lists/:id/reorder`, which loads the list's full membership order, applies the anchor, and rewrites every position through the service-role-only `reorder_list_members(list_id, member_ids)` RPC. Migration `20261118130000_list_membership_positions.sql` adds nullable `lead_list_members.position` and `company_list_members.position`. Effective order is `position asc nulls last, created_at desc, id desc`, so a list that has never been reordered stays newest-first and new members append. Reordering is disabled while a table search is active.
- **Changed:** `DataTable` gained an optional `rowReorder` prop that makes the existing rows draggable; the sequences table and every caller without it behave exactly as before. New pure helpers `lib/lists/reorder.ts` (`moveIdBefore`, `moveIdAfter`, `idBefore`, `idAfter`) and `mergeRowOrder` in `lib/lists/member-order-schema.ts` are shared by both features, and the workspaces keep an optimistic page order that reverts on a failed write.
- **Changed:** Table text cells now edit on double-click instead of single click. A single click on a lead or company name opens that row's edit dialog, a single click on LinkedIn or Website follows the link, and the other editable cells do nothing on a single click. `EditableCell` gained an `onActivate` hook for the name cells; the row edit dialog remains keyboard-accessible.
- **Why:** Ben asked for drag-and-drop reordering and for double-click-only inline editing.
- **Where:** `components/lists/list-panel.tsx`, `components/common/{data-table,editable-cell}.tsx`, `components/leads/{lead-columns,leads-workspace}.tsx`, `components/companies/{company-columns,companies-workspace}.tsx`, `lib/drag-preview.ts`, `lib/lists/{reorder,tree,types,schema,member-order-schema}.ts`, `lib/supabase/{folders,lists,leads,companies,members-order}.ts`, `app/api/folders/reorder/route.ts`, `app/api/lists/reorder/route.ts`, `app/api/lists/[id]/reorder/route.ts`, and the two 2026-11-18 migrations. Typecheck, lint, the full test suite, and build pass. Both migrations are applied to the linked project; the drag interactions have not been exercised in a browser yet, and touch devices and moving a list between folders are out of scope.

## 2026-11-16 — Removed instructional add-on text from the sequences wizard

- **Removed:** Decorative copy that sat next to buttons and headings in the sequence wizard: "Sends first, as soon as the sequence launches" on the opener, "Choose a list to load its people" in the Audience header, "Unsaved changes" beside Back/Cancel, the "N of 20 steps used" counter under Add follow-up, the Preview stage's descriptive paragraph, and the "Only active mailboxes can send. Manage them in Settings." line when a mailbox is active. The dirty-flag state that fed the unsaved label is gone with it.
- **Why:** Ben asked to remove unnecessary add-on text next to buttons.
- **Where:** `components/sequences/wizard/{sequence-wizard,audience-stage,content-stage,preview-stage,settings-stage}.tsx`. No API, schema, or migration change. Verified with an authenticated browser run (12/12 checks, including that each removed string is absent) through the Audience, Content, and Preview stages.

## 2026-11-16 — Sequence name and category moved into the wizard header

- **Changed:** The wizard header's title line is now the editable sequence name and the line beneath it the editable category, replacing the static "New sequence" / "Untitled draft" text. Both are editable from every stage and still save with the Audience Continue or at launch. The separate **Sequence details** card is gone from the Audience stage, so the people table uses the full width.
- **Changed:** Name and category validation errors now surface under the header fields instead of inside the stage card.
- **Why:** Ben wanted the audience table to have the space and the header text itself to be the editable fields.
- **Where:** `components/sequences/wizard/sequence-wizard.tsx`, `components/sequences/wizard/audience-stage.tsx`. No API, schema, or migration change.

## 2026-11-16 — Categories removed; progression drives a Finished status

- **Removed:** Sequence categories. The wizard header keeps only the name, the detail page drops the category line, the API and repository no longer accept or select it, and the spec's schema, Inbox/Engagement filters, and API notes now filter by sequence instead. Migration `20261116150000_remove_sequence_category.sql` drops the column — **applied on 2026-11-18** after the production push was approved; `createSequence()` no longer writes the legacy NOT NULL column.
- **Changed:** The all-sequences Status is Draft/Active/Finished. A stored `completed` row reads Finished, and so does an active row whose progression bar has reached the end.
- **Changed:** Progression is now per section: each step segment fills by that section's `sent / (sent + scheduled)` share, so the bar reaches the end only when every created message has been sent. A section with no messages stays empty; a step-less sequence shows “—”.
- **Changed:** The wizard uses `max-w-7xl`, and the audience table's name/email/company/title cells truncate with hover titles, so the table fits without horizontal scrolling.
- **Where:** `lib/sequences/{schema,types}.ts`, `lib/supabase/sequences.ts`, `components/sequences/{sequence-columns,sequence-status-badge,sequence-progression}.tsx`, `components/sequences/wizard/{sequence-wizard,audience-stage,audience-columns,wizard-utils}.tsx`, migration `20261116150000_remove_sequence_category.sql`, spec §1.5/§2.3/§2.4. Verified with an authenticated run against a production build; seeded rows removed with zero residue.

## 2026-11-16 — All-sequences table: status merge, progression, icon performance

- **Removed:** The Category column from the All Sequences table. Category remains a sequence field in the wizard and detail page (the Inbox will filter by it).
- **Changed:** Status and Current state merged into one Status column with the three lifecycle states only: Draft, Active, Completed. A paused active sequence reads Active in the table; the detail page keeps the Paused badge and banner.
- **Added:** A **Progression** column with a segmented bar — one segment per email step, filled for each step with at least one sent message. Loader changes count `sequence_steps` positions (before the no-enrollments early return, so unlaunched drafts still show segments) and the distinct positions behind sent messages; a completed sequence always shows a full bar, and a draft with no steps shows “—”. The bar is a `role="progressbar"` with “N of M steps sent”.
- **Changed:** The Performance cell is now four icon/value pairs — scheduled (calendar-clock), sent (send), open rate (mail-open), reply rate (reply) — with tooltips and screen-reader labels replacing the words. The detail page's performance card is unchanged.
- **Changed:** The three-dots column header is now a visible **Actions** title.
- **Where:** `lib/sequences/types.ts`, `lib/supabase/sequences.ts`, `components/sequences/{sequence-columns,sequence-performance,sequence-progression}.tsx`. No API, schema, or migration change. Verified with an authenticated run against seeded draft/active/completed sequences: headers correct, paused active rows read Active, bars showed 2 of 3, 2 of 2, 0 of 2, and “—”, and the icon metrics matched the events (Active 1/2/50%/100%, Completed 0/2/100%/0%); seeded rows removed with zero residue.

## 2026-11-16 — Preview renders in the composer font and edits per recipient

- **Changed:** The wizard's Preview stage now renders each email in the app's font instead of the iframe's default serif. The sandboxed document is built with the resolved `font-family` and the collected `@font-face` rules from the page, so previews read like the Email content composer; block spacing, headings, lists, links, and images get matching styles.
- **Added:** Every step card in Preview has **Edit for {first name}**, opening the email composer prefilled with that recipient's rendered subject and body. Saving stores a per-recipient override; the card then shows an **Edited for {first name}** badge and **Reset to step** removes it. Edits are per step and per recipient, are draft-only, and the preview refetches after each save.
- **Added:** Migration `20261116120000_m5_recipient_overrides.sql` (additive, owner-selectable table `sequence_step_overrides`, RLS, SELECT-only grant) and `20261116140000_m5_recipient_override_claim.sql`, which replaces `claim_due_message()` so a recipient override wins per field over the step's template/override at send time while keeping the any-selected-day predicate.
- **Added:** `app/api/sequences/[id]/overrides/route.ts` (PUT saves one recipient/step override, blank fields fall back; both blank deletes; DELETE removes one), `lib/sequences/{overrides,preview-document}.ts`, preview payload `overridden`, and step-replacement cleanup of overrides for removed positions.
- **Why:** Ben asked for the preview to match the composer font and to edit each recipient's message individually.
- **Where:** `components/sequences/wizard/preview-stage.tsx`, `app/api/sequences/[id]/{preview,overrides}/route.ts`, `lib/{sequences/{schema,types,overrides,preview-document},supabase/sequences}.ts`, the two migrations, and new pure-module tests. Both migrations were applied to the linked project on 2026-11-16 (with the pending weekend-sends migration). Verified by two zero-residue checks: 7/7 claim checks against the linked database (the recipient override wins the subject, a blank body falls back to the template, overrides bind to their own step position, and deletes leave the others), and 7/7 authenticated browser checks against a local production build (the preview iframe's computed font equals the app's, saving an edit shows the badge and renders the new body, the override survives `replace_sequence_steps`, and reset restores the step). `lint`, `typecheck`, `test` (610 tests), and `build` pass.

## 2026-11-16 — Sequence audience uses a list picker and the People table

- **Changed:** The wizard's Audience stage no longer asks for lead lists as checkboxes and then pre-selects every eligible lead for deselection. A **Choose list** popup (grouped by folder, searchable, with member counts) chooses one list; its people then render in the same table shape as `/leads` — avatar/name, email, company, job title, and an Audience column — with the same search, pagination, and row checkboxes. Selection starts empty and only grows on an explicit click.
- **Changed:** Blocked (already in an active sequence) and Suppressed rows show their reason and have disabled checkboxes; Warned rows (emailed in the last 30 days) stay selectable with their amber reason. A per-list count line summarizes included/warned/blocked/suppressed. Switching lists keeps selections made in other lists, so an audience can still span several lists; the visited lists and selected lead ids are persisted on the draft as before.
- **Added:** `components/sequences/wizard/{audience-list-picker,audience-columns}.tsx`; `DataTableSelection.isRowSelectable` in `components/common/data-table.tsx` so the shared table can disable specific rows (and skip them in select-all).
- **Why:** Ben asked to pick a list from a popup and select leads from the familiar table instead of choosing lists and deselecting leads.
- **Where:** `components/sequences/wizard/{audience-stage,audience-list-picker,audience-columns,sequence-wizard,wizard-utils}.tsx`, `components/common/data-table.tsx`. No API, schema, or migration change; `POST /api/sequences/audience` is called per active list. Verified with an authenticated local run: four buckets rendered with disabled rows, selection persisted across list switches, the draft saved both lists and three leads, and edit mode restored them; test data removed with zero residue.

## 2026-11-16 — Sequences can send on weekends

- **Changed:** The sending window now accepts any ISO weekday 1–7, including Saturday and Sunday, in the wizard and the API. The claim RPC no longer hard-codes Monday–Friday; it sends on exactly the days the sequence selects. Next-step scheduling (`nextValidSendTime`) honors weekend days too.
- **Why:** Ben should be able to adjust every sending setting, including weekend sends; the old restriction made the Saturday/Sunday checkboxes permanently disabled.
- **Where:** `lib/sequences/schema.ts`, `lib/engine/time-window.ts`, `components/sequences/wizard/{settings-stage,sequence-wizard}.tsx`, their tests, and migration `20261116130000_allow_weekend_sends.sql`. Spec §1.6 M4, §2.2, §2.3, and §2.9 updated; no table, RLS, or grant changes.

## 2026-11-16 — M9 reliability and failure-proofing milestone defined

- **Added:** **M9. Reliability, observability, and failure-proofing** as a spec milestone between M8 and the demo site, with ten acceptance criteria: tick/poll heartbeats and stale-job warnings; a Settings Health page for jobs, queue state, errors, invariants, mailboxes, and backups; a deduplicated error log with no secrets or email content; periodic safety-invariant checks; independent deduplicated alerts; safe audit-logged recovery that reconciles before requeueing and can never resend; a confirmed backup policy and rehearsed restore; fault-injection tests; a reliability runbook; and a clean week on production.
- **Added:** [`docs/reference/reliability.md`](docs/reference/reliability.md) — the failure model and planned design: `cron_runs`, `app_errors`, and `recovery_actions` tables; heartbeat thresholds (tick 5 min warn / 10 min alert, poll 15/30); the Health page sections; the invariant list; alert transport independent of the failing component (optional owner webhook); recovery safety rules; restore rehearsal; and open decisions.
- **Changed:** MVP acceptance is now **M0–M9**, with M9's clean production week providing the evidence for the MVP soak. Spec §2.8 build order gains step 9, and §2.9 risks gain silent cron/tracking, stalled sequences, and unrecoverable data. `project_status.md`, `architecture.md`, `CLAUDE.md`, `README.md`, and `reference_docs.md` now describe M9 as planned and unbuilt.
- **Why:** Ben uses Gatherer for real networking and wants to know when sequences break or tracking stops instead of discovering it by inspecting logs or the database.
- **Where:** `Core Documentation/gatherer-project-spec.md` §1.6, §2.8, §2.9; `Core Documentation/docs/reference/reliability.md`; `Core Documentation/{project_status,architecture,CLAUDE,reference_docs,changelog}.md`; `README.md`; `.claude/commands/{git-branch,change-docs}.md`. No app code, schema, or migration changed.

## 2026-11-16 — Sequence template steps prefill an editable composer

- **Changed:** In the sequence wizard's Email content stage, choosing a template now fills the subject and body boxes with that template's content. Edits are saved per step as `subject_override`/`body_override` while the step stays linked to its template, so template performance attribution keeps working. A **Reset to template** action clears the overrides, switching a template step to Custom keeps the content already shown, and the Preview stage labels an edited template step **Edited** rather than **Custom**.
- **Why:** Template mode previously showed only a dropdown, so any per-step tweak meant discarding the template link by switching to Custom.
- **Where:** `components/sequences/wizard/{content-stage,preview-stage,sequence-wizard}.tsx`; `lib/sequences/steps.ts` (normalization preserves overrides on template steps instead of clearing them); `lib/sequences/steps.test.ts`.

## 2026-11-16 — M5 Sequences UI, launch, performance, and opt-out implemented

- **Added:** Migration `20261116090000_m5_sequences.sql` (applied to the linked project; additive): `sequences.paused_at`, `audience_list_ids`, and `audience_lead_ids`; enrollments/messages/reply-event indexes; `claim_due_message()` replaced with a `paused_at is null` predicate; and two service-role-only RPCs — `replace_sequence_steps()` (locks the sequence, requires `draft`, validates and swaps all steps in one transaction) and `launch_sequence()` (locks the sequence, requires an active mailbox and step 0, enrolls only leads without an active enrollment, creates one step-0 message per new enrollment, and activates the sequence atomically).
- **Added:** The all-sequences table at `/sequences` with Name, Category, Status, Current state, Created, and Performance (scheduled, sent, open rate, reply rate). `lib/sequences/metrics.ts` aggregates distinct sent messages, opened messages, and replied enrollments; `lib/sequences/state.ts` derives Not started / Next follow-up in N days / Paused / Stalled / Finished. Rows open, edit drafts, pause/resume active sequences, and delete drafts.
- **Added:** The four-stage wizard at `/sequences/new` and `/sequences/[id]/edit`: audience (name, category, lead lists, classified leads), email content (template or custom TipTap step per position, days after previous), preview (per lead × step renders with unresolved-attribute badges), and settings (mailbox, weekdays, window, timezone, opt-out toggle) with Launch. `lib/sequences/audience.ts` buckets leads suppressed → blocked → warned → included; only included and warned are selectable, and the snapshot is persisted on the draft and sent explicitly at launch.
- **Added:** Owner-gated `/api/sequences` (GET/POST), `/api/sequences/audience` (POST), `/api/sequences/:id` (GET/PATCH/DELETE), `/api/sequences/:id/steps` (PUT), `/api/sequences/:id/{launch,preview,pause,resume}` (POST). Draft violations return 409 `sequence_not_draft` with clear copy; product validation errors return 400; preview caps at 25 leads × 10 steps × 150 renders.
- **Added:** The opt-out surface deferred from M4: the wizard's settings toggle persists `sequences.include_optout`; `lib/engine/render.ts` appends an unsubscribe footer to the HTML **and** plain-text parts ahead of the tracking pixel; the public `/u/[token]` page resolves the token to one **sent** message, shows the recipient address, and unsubscribes only on an explicit POST. `lib/supabase/optout.ts` adds suppression (reason `unsubscribe`), records one `unsubscribe` event deduped by `source_message_id = optout:<message id>`, stops the enrollment unless already `stopped`/`completed`, and cancels remaining steps.
- **Changed:** The claim now ignores paused sequences, and preflight re-checks that the sequence is still active and unpaused after a claim, requeuing the row without consuming an attempt. Terminal enrollment writes close their sequence once no active enrollment remains.
- **Fixed during local verification:** audience auto-selection mutated refs inside a React state updater, so Strict Mode's double-invoke reset the default selection to zero — the decision is now made outside the updater; the opt-out action's redirect to the same URL left the confirm state on screen — it now calls `revalidatePath` first; Current state now says “1 day”, not “1 days”. The Settings, Leads, and Companies dialogs also lost redundant helper copy.
- **Verification:** an authenticated local Playwright run exercised the table, all four stages, draft → launch, pause, locked edits, metrics, suppressed classification, invalid tokens, and the full opt-out flow; the test sequence, enrollment, message, event, suppression, template, lead, list, and folder were deleted with zero residue, and the minted session was revoked. Lint, typecheck, **593 tests in 45 files**, and build pass. Not deployed or production-verified; the live 3-step send remains the M4/M5 sign-off.
- **Where:** `lib/sequences/**`, `lib/supabase/{sequences,optout}.ts`, `app/api/sequences/**`, `app/(app)/sequences/**`, `components/sequences/**`, `app/u/[token]/**`, `lib/engine/{render,send,preflight}.ts`, and migration `20261116090000_m5_sequences.sql`.

## 2026-11-15 — M4 verified on production (non-send surface)

- **Verified on production:** with an authenticated Playwright run against the deployed app — **17/17** checks: pixel GIF for a known token with benign fetch → event, proxy UA → `probable_proxy`, owner cookie → no event, unknown token and HEAD → GIF without writes; `/api/cron/tick` 401 without the secret; Settings mailbox daily-cap edit and soft disconnect; suppression add/remove; defaults save and restore; `/spike` still renders.
- **Verified against the production database:** the seeded claim engine passed **12/12** — weekday/window rejection, zero and reached daily caps, mailbox gap, two concurrent claims never returning the same row, and the one-active-enrollment 409 constraint.
- **Scheduler confirmed:** the Supabase `gatherer-tick` job is active, runs every minute, and its scheduled calls to the deployed endpoint return 200; an unauthenticated call returns 401.
- **Cleanup:** every seeded mailbox, sequence, template, lead, enrollment, message, and suppression entry was deleted (zero residue); the admin-minted session was revoked; settings were restored. OAuth connect remains a manual check, and the live send / stop-on-reply / DSN bounce / retry criteria remain deferred to M5 by Ben's decision.
- **Docs corrected:** the failure policy now matches the hardened code (429 retries at 60s/300s; network/timeout, 408, and 5xx reconcile by RFC 822; sender-side 4xx stops without bounce or suppression), and the sending tick, poll application, pixel, and Settings are described as implemented rather than planned. Merged at `3bfdb72`.
- **Where:** deployed `main` at `870fa32`; evidence in `Core Documentation/project_status.md`.

## 2026-11-15 — M4 sending engine and Settings implemented (live Gmail verification deferred to M5)

- **Added:** Migration `20261115190000_m4_sending_engine.sql` (applied to the linked project): `messages.mailbox_id/to_email/rendered_body/rendered_body_text/claimed_at/reconcile_attempts`, a DB default for `tracking_token`, `events.source_message_id`, claim-supporting indexes, unique event/suppression keys, and `public.claim_due_message()` — a `SECURITY DEFINER` function executable only by `service_role` that locks `messages` and `mailboxes`, enforces the sequence weekday/window (sequence timezone), the per-mailbox daily cap (settings timezone), the mailbox gap, and marks the row `sending` with a generated RFC 822 id and a randomized next-send gap.
- **Added:** The sending engine: `app/api/cron/tick` (cron-secret), `lib/engine/{send,preflight,reconcile,after-send}.ts`, and `lib/engine/{retry,time-window,render}.ts`. One message per tick; never auto-retried; ambiguous sends reconcile by RFC 822 Message-ID; retries back off 60s then 300s up to 3 attempts; stuck `sending` rows are proven before retry; revoked tokens pause the mailbox; suppression and a prior-thread reply check run immediately before every send; the next step is scheduled using that step's `days_after_previous` inside the sequence window.
- **Added:** HTML email support in `lib/gmail/mime.ts` (`multipart/alternative` with plain-text + HTML), HTML-escaped attribute interpolation in `lib/engine/render.ts`, and the open pixel at `/api/t/o/[token]` (always a 1×1 GIF; records `open` events with proxy/own-view heuristics).
- **Changed:** The poll now writes `events`, stops enrollments (`replied`/`bounced`/`stopped`), adds suppression, and cancels remaining steps, using a new `lib/poll/{match,decide,optout-text}.ts`; `spike_sends` recording continues until the M0 day-8 sign-off.
- **Added:** Settings: owner-gated `GET|PATCH /api/settings`, `PATCH|DELETE /api/mailboxes/:id`, `GET|POST /api/suppression`, `DELETE /api/suppression/:id`; rebuilt Mailboxes (status, token age, inline daily cap, Reconnect, Disconnect), Suppression (search, add, remove), and Defaults (timezone, default cap, gaps) pages. Mailbox connect is owner-gated and the OAuth callback lands on `/settings`; `/spike` still works.
- **Deferred by Ben:** the `/u/<token>` opt-out link/page and the `include_optout` line (M5), and live Gmail send/reply/bounce verification (M5).
- **Fixed after review (2026-11-15):** the mandatory reviewer found a double-send path and several hardening gaps, all fixed:
  - **Never-retry classification corrected:** a network error/timeout (no HTTP status), a 408, or a 5xx is now **ambiguous** (reconcile by RFC 822, never resend); 429 remains retryable; 401 and permission 403 pause the mailbox; a 403 rate limit retries; other 4xx failures stop the enrollment without bounce or suppression (the DSN/reply poll supplies bounces and suppression).
  - **Concurrent reconciliation hardened:** `messages(enrollment_id, step_id)` is unique and `createNextMessage` is an idempotent upsert; `messages.after_send_pending` marks sent rows whose next-step scheduling has not finished, and the tick resumes them, so a transient DB failure cannot stall a sequence or duplicate a follow-up.
  - **Metrics:** replies and bounces matched to a `completed` enrollment now record their `events` row without changing the status.
  - **“Stop” detection:** only a bare stop, an explicit “stop emailing/sending/contacting…”, or the existing unsubscribe phrases count; ordinary prose containing “stop” is a reply.
  - Scheduling never places a next step on a weekend the claim cannot send; a duplicate suppression race returns 409; the /spike OAuth anchor is lint-exempt because it needs a full document navigation.
  - **Second review pass:** after-send now re-reads the enrollment and never overwrites a terminal status (a reply that landed during an ambiguous send stays `replied`); sender-side 4xx failures stop the enrollment without bouncing or suppressing the lead (the DSN poll remains the bounce path); reconciliation lookup failures count toward the unconfirmed limit so they cannot starve recovery, and a context-missing row clears `after_send_pending`; the poll applies in-run status changes so one slice cannot regress `stopped` to `replied`; a 403 `dailyLimitExceeded` retries instead of pausing the mailbox.
  - New migration `20261115200000_m4_engine_hardening.sql` adds `messages.after_send_pending`, its index, and the unique `(enrollment_id, step_id)` index. **Applied to the linked project on 2026-11-15 with Ben's approval** (the messages table was empty, so the unique index applied cleanly).
- **Merged:** `main` with `--no-ff` at `870fa32`; the second reviewer pass's findings were fixed in `c37774b` (terminal-status protection in after-send, no suppression on sender-side 4xx, reconciliation fairness and pending-flag cleanup, in-run poll status overrides, daily-limit retry). Checks passed on the merged tree.
- **Verified locally (2026-11-15):** lint, typecheck, **525 tests in 39 files**, and build pass. A seeded claim check passed 12/12 (weekday/window, zero and reached daily caps, mailbox gap, two concurrent claims never duplicating, one-active-enrollment 409). A runtime check passed 17/17 (pixel GIF/benign/proxy/owner-cookie/unknown/HEAD, tick 401, mailboxes cap + disconnect, suppression add/remove, defaults save, `/spike` renders). Zero seeded residue; settings restored.
- **Where:** `supabase/migrations/20261115190000_m4_sending_engine.sql`, `lib/engine/**`, `lib/poll/**`, `lib/settings/**`, `lib/supabase/{messages,enrollments,settings,suppression,tracking}.ts`, `app/api/cron/tick/route.ts`, `app/api/t/o/[token]/route.ts`, `app/api/{settings,mailboxes,suppression}/**`, `app/(app)/settings/**`, `components/settings/**`, `lib/gmail/{mime,client,types}.ts`, `lib/spike/check-mailbox.ts`.

## 2026-11-15 — M3 verified on production

- **Verified:** all five M3 criteria passed on the deployed Vercel app with authenticated Playwright runs against `main`: **25/25** checks (browser tab titles on nine routes; the compact Templates header and **Email template** / **Created** rows with name/subject/created/chevron; composer formatting, link and image insert, attribute insert with fallback; saved HTML persistence; prefilled edit; delete; 375px layout) and **8/8** Companies inline-tag checks. Unauthenticated `/api/templates` returns 401 and `/sequences/templates` redirects to `/login`.
- **Cleanup:** every temporary template, company, list, and tag was deleted with zero residue, and the admin-minted sessions were revoked.
- **Why:** M3 is done only when the deployed app passes its criteria, not just local checks.
- **Where:** production `main` (review fixes at `756c2e7`); evidence in `Core Documentation/project_status.md`.

## 2026-11-15 — M3 review follow-ups: template paging, cheaper list, honest bulk counts

- **Fixed:** `listTemplates()` now pages past Supabase's 1,000-row response cap, and accepts `{ withRates: false }`. The Templates page uses that option, so loading the list no longer runs the `sequence_steps → messages → events` open-rate chain it never displays; `GET /api/templates` still returns rates.
- **Fixed:** Bulk delete results count only rows that actually existed. A repeated or stale id is neither deleted nor failed, for both leads and companies.
- **Verified locally (2026-11-15):** lint, typecheck, **380 tests in 31 files**, and build pass. An authenticated Playwright run seeded 1,005 templates and confirmed both `GET /api/templates` and the Templates page return all 1,005; bulk-delete API calls with one real and one missing id returned `{deleted:1, failed:0}`, and a missing-only request returned zero. Zero seeded residue and the session was revoked. The M3 checklist passed 25/25 and the inline company-tag check 8/8.
- **Merged:** `main` with `--no-ff` at `756c2e7`; the mandatory reviewer pass found no blocking findings (four Low notes: a duplicated JSDoc line on `listTemplates`, the shared 1,000-row Max Rows assumption, multi-page read isolation, and a log wording nit).
- **Where:** `lib/supabase/templates.ts`, `app/(app)/sequences/templates/page.tsx`, `lib/supabase/leads.ts`, `lib/supabase/companies.ts`.

## 2026-11-15 — M3 templates and Leads polish merged to main

- **Changed:** Merged `m3-templates-and-leads-polish-2026-11-15-182643` into `main` with `--no-ff` at `c24f819`. It brings M3 Templates (the pure renderer and schemas, owner-gated template CRUD/preview APIs, the **Email template** / **Created** list with name/subject/created rows and a chevron row link, the TipTap email composer with no preview and Delete on the edit page) and the Leads/Companies polish (compact single-line headers, contact avatars, inline field editing, inline company tags in the Custom tags cell, page-scoped selection with bulk delete and list membership, user-selectable folder colors with two additive migrations, and per-route browser tab titles).
- **Fixed before merge:** the mandatory reviewer flagged docs claiming the template row shows the subject while the code rendered the body opening. Ben chose the subject; commit `db6f081` renders `template.subject` and corrects the affected docs.
- **Verified:** the `feature-dev:code-reviewer` pass found no blocking findings; lint, typecheck, **380 tests in 31 files**, and build pass on the merged tree. M3 is **not** verified on production yet.
- **Where:** `main` at `c24f819`; `lib/templates/**`, `lib/supabase/templates.ts`, `app/api/templates/**`, `app/(app)/sequences/templates/**`, `components/templates/**`, the Leads/Companies workspaces and `/api/{leads,companies}/bulk`, `supabase/migrations/20261115165000_folder_color.sql` and `20261115172000_folder_color_brown.sql`.

## 2026-11-15 — Public demo site requirement and isolation plan recorded

- **Added:** The final MVP building step is a separate public demo for friends and recruiters: a shareable link with fictional fixtures, its own deployment, no production Supabase project or secrets, no Gmail sending/mailbox/cron/pixel/opt-out, and no server-side storage of visitor input. It must not be able to reach or affect the production app or database.
- **Added:** [`docs/reference/demo-site.md`](docs/reference/demo-site.md) — hard constraints, the recommended `DEMO_MODE` separate-project architecture and data seam, options considered (an ephemeral demo database is rejected under the no-storage rule), a work breakdown, and an isolation checklist. Spec §1.6 now carries the acceptance checklist; the README roadmap and project status list the demo as the final step after MVP acceptance.
- **Why:** Ben wants to show the finished app to friends and potential recruiters without exposing real data, mailboxes, or the production database.
- **Where:** `Core Documentation/gatherer-project-spec.md` §1.6, `Core Documentation/docs/reference/demo-site.md`, `Core Documentation/reference_docs.md`, `Core Documentation/project_status.md`, `Core Documentation/architecture.md`, `Core Documentation/CLAUDE.md`, `README.md`.

## 2026-11-15 — Primary buttons use the Gatherer turquoise

- **Changed:** The Button `default` variant now uses the brand turquoise (`bg-brand text-white hover:bg-brand-hover`) instead of the black primary. `brand` remains an explicit alias, so create/add call sites are unchanged. Save, non-destructive confirm actions, dialog submits, and any future unlabeled primary button are now turquoise; destructive buttons stay red, and outline/secondary/ghost/link are unchanged.
- **Why:** Requested: every black button should use the Gatherer accent, now and going forward.
- **Verified locally (2026-11-15):** the template editor’s `default`-variant Save computes to `rgb(34, 157, 200)` with white text in the authenticated browser; Cancel/Delete remain white outline (Delete red). Typecheck, lint, **377 tests in 31 files**, and build pass.
- **Where:** `components/ui/button.tsx`, `Core Documentation/CLAUDE.md` (design style).

## 2026-11-15 — Templates header is just the title; subject restored again

- **Changed:** The Templates page header now reads only **Templates**; the `/ N templates` breadcrumb and its `countLabel` were removed.
- **Changed:** The second line under each template name is the subject again. The working file had reverted to the body preview a second time (an outside concurrent write — the file is untracked); the row now renders `template.subject` unconditionally and no longer imports `templateBodyText`.
- **Why:** Requested: the count is noise in the header, and the subject — not the body — should identify each template under its name.
- **Verified locally (2026-11-15):** an authenticated browser screenshot shows the plain **Templates** title, the Email template / Created column titles, and name/subject rows; typecheck, lint, **377 tests in 31 files**, and build pass.
- **Where:** `components/templates/templates-workspace.tsx`.

## 2026-11-15 — People search placeholder fits

- **Changed:** The People placeholder ("Search by name, email, company, or title") now renders at 12px instead of 14px, using a new `SearchInput` `inputClassName` hook so the change stays scoped to this search. An empty search also releases the right padding reserved for the clear/spinner controls, and the People search width is `sm:w-72` (previously `sm:w-64 lg:w-72`).
- **Why:** Requested: the placeholder was cut off at "company". Only 192px of the 288px input was available for text while empty.
- **Verified locally (2026-11-15):** measured in the authenticated browser at 1440px and 800px — the 230px placeholder fits in 242px of content; typing restores the 64px right padding and shows the clear button. Typecheck, lint, **377 tests in 31 files**, and build pass.
- **Where:** `components/common/search-input.tsx`, `components/leads/leads-workspace.tsx`.

## 2026-11-15 — Company tags are edited directly in the cell

- **Changed:** The Custom tags cell is now the tag editor. Clicking it opens a popover with a “Search or create a tag” field: typing filters existing tags, choosing one attaches it, and a name that does not exist offers **Create “<name>”** (case-insensitive reuse still applies). Applied tags appear as removable chips inside the popover, and each attach/remove saves immediately through `POST|DELETE /api/companies/:id/tags`.
- **Removed:** The Tags action in the selection toolbar and the `CompanyTagsDialog` (file deleted). Edit, Delete, Add to list, and Remove from list remain in the toolbar.
- **Why:** Requested: add tags straight from the cell rather than through a menu and dialog.
- **Verified locally (2026-11-15):** typecheck, lint, **377 tests in 31 files**, and build pass. An authenticated Playwright run against the local dev server created a temporary company, confirmed the toolbar has no Tags action, opened the cell, created a tag, confirmed it in the database, reloaded to confirm persistence, removed it, and confirmed the cell returned to “—” with zero residue; the temporary session was revoked.
- **Where:** `components/companies/company-tags-cell.tsx`, `components/companies/company-columns.tsx`, `components/companies/companies-workspace.tsx`.

## 2026-11-15 — Templates list has Email template and Created column titles

- **Added:** Two column titles above the templates rows: **Email template** over the name/subject block and **Created** over the date. They use the table-header style (`text-xs font-medium tracking-wide text-gray-500`), share the row's `px-2`/`gap-8` rhythm, and the created column has a fixed 7rem width so the date sits under its title.
- **Changed:** The row's second line is the subject again; the file had reverted to the body preview. The templates loading skeleton now reserves the same column-title and date width.
- **Why:** Requested: label the two data columns so the list reads like a table without adding column rules.
- **Verified locally (2026-11-15):** lint, typecheck, **377 tests in 31 files**, and build pass. Not browser-verified (the dev server requires owner login) and not deployed.
- **Where:** `components/templates/templates-workspace.tsx`, `app/(app)/sequences/templates/loading.tsx`.

## 2026-11-15 — Browser tab title follows the current page

- **Changed:** Every route exports its own `metadata.title`, so the browser tab names the page instead of always reading “Gatherer”: People, Companies, Sequences, Inbox, Engagement, Templates, New template, Edit template, Finder, Settings, Defaults, Suppression, Log in, and Spike. The root layout keeps “Gatherer” as the default (for example the root redirect).
- **Why:** Requested: the tab should make it obvious which page is open.
- **Verified locally (2026-11-15):** typecheck, lint, and build pass; an authenticated Playwright run read each expected title on nine routes and confirmed “Edit template” after navigating from the list.
- **Where:** `app/**/page.tsx`, `app/layout.tsx` (default title).

## 2026-11-15 — Page headers sit on one line above a gray rule

- **Changed:** People, Companies, and Templates share one header band: the title plus context (list name or template count), search, and the add button are on one line, followed by a gray bottom rule (`border-b border-gray-200`) and a little space before the table or list.
- **Changed:** The title and context share one typographic treatment: the folder name (or the page name when the list is unfiled), a gray forward slash, and the list name are all `text-lg font-medium` in black, so they read as one heading (for example `Lehigh / Delta Upsilon`, falling back to `People / Delta Upsilon` when unfiled; Templates shows `Templates / 2 templates`); with no list selected only the page name shows. The Companies "no list" header gets the same rule, and the loading skeletons mirror it.
- **Why:** Requested: add actions belong on the page header line, and the header should be visibly separated from the content below it.
- **Verified locally (2026-11-15):** lint, typecheck, **377 tests in 31 files**, and build pass. Not browser-verified (the dev server requires owner login) and not deployed.
- **Where:** `components/leads/leads-workspace.tsx`, `components/companies/companies-workspace.tsx`, `components/templates/templates-workspace.tsx`, `app/(app)/leads/loading.tsx`, `app/(app)/leads/companies/{loading,page}.tsx`, `app/(app)/sequences/templates/loading.tsx`.

## 2026-11-15 — Templates list shows the subject and separates rows with gray lines

- **Changed:** The second line under each template name is now the template subject (for example, name "cold outreach to founders" with the subject "Lehigh student looking to learn more"), not the visible opening of the body. The list no longer imports `templateBodyText`; `lib/templates/body.ts` still serves the body schema's content check.
- **Changed:** Rows are separated by a gray horizontal rule (`divide-y divide-gray-200`). There are no vertical/column rules, keeping the list's columns line-free.
- **Why:** Requested: the subject identifies a template more usefully than the body opening, and the rows needed visible separation.
- **Verified locally (2026-11-15):** lint, typecheck, **377 tests in 31 files**, and build pass. Not browser-verified (the dev server requires owner login) and not deployed.
- **Where:** `components/templates/templates-workspace.tsx`.

## 2026-11-15 — Row selection and bulk actions replace the per-row 3-dot menus

- **Changed:** People and Companies now open with a checkbox column at the far left, aligned with the other columns' text inset, instead of a 3-dot menu on the right. Selecting rows drops a bar in above the table that reads "N selected", lists the actions inline, and offers a clear (×) button. The bar keeps the single-record actions (Edit for People; Edit and Tags for Companies, enabled with exactly one selected row) and adds bulk Delete and Add to list / Remove from list for any selection. The header checkbox selects or clears the whole page and shows an indeterminate state for a partial selection.
- **Added:** `POST /api/leads/bulk` and `POST /api/companies/bulk`, owner-gated like every other audience handler, with `delete`, `add_lists`, and `remove_lists` over up to 100 unique ids in one request. Memberships are one `upsert` (add) or one `delete` (remove); bulk lead delete reports `deleted` / `blocked` / `failed`, because a lead in an enrollment is still refused. The add/remove picker groups lists by folder, excludes the current list when adding, and offers only lists a selected row belongs to when removing.
- **Changed:** Selection is page-scoped and resets when the list, search, or page changes (the server page keys the workspace by those values). The old `lead-row-actions.tsx` and `company-row-actions.tsx` are deleted; nothing renders a per-row menu any more.
- **Why:** Requested: select one or many rows from the left and act on them from a single bar, including editing several records at once.
- **Verified locally (2026-11-15):** lint, typecheck, **377 tests in 31 files** (new `listGroups` and bulk-schema cases), and build pass. Not browser-verified — the local dev server requires owner login — and not deployed.
- **Where:** `components/common/{data-table,selection-toolbar}.tsx`, `components/ui/checkbox.tsx`, `components/lists/list-membership-dialog.tsx`, `components/{leads,companies}/**`, `app/(app)/leads{,/companies}/page.tsx`, `app/api/{leads,companies}/bulk/route.ts`, `lib/supabase/{leads,companies}.ts`, `lib/lists/{schema,tree}.ts`.

## 2026-11-15 — List member counts moved into the sidebar

- **Changed:** Each list in the People/Companies mini sidebar now shows its total member count as a plain number to the right of the name. The count comes from one per-type membership scan attached in `getListTree`, and refreshes with the tree after adds, deletes, or list-membership changes.
- **Removed:** The `N people` / `N companies` count beside the list name in the page header; the header now shows just the list name.
- **Note:** The sidebar number is the unfiltered total for the list, so a table search does not change it.
- **Why:** Requested: the quantity belongs next to the list it describes, not above the table.
- **Verified locally (2026-11-15):** typecheck, lint, **370 tests in 31 files**, and build pass.
- **Where:** `lib/lists/types.ts` (`AudienceList.member_count`), `lib/supabase/lists.ts` (`listMemberCounts`, `getListTree`), `components/lists/list-panel.tsx`, `components/{leads,companies}/*-workspace.tsx`.

## 2026-11-15 — Create/add actions use the brand accent

- **Changed:** Added a `brand` Button variant (`bg-brand text-white hover:bg-brand-hover`) and applied it to create/add actions: Add lead, Add company, Add template, the create-mode submit buttons in the lead, company, folder, and list dialogs, Create tag, and the New folder/New list icon buttons. Edit-mode Save buttons remain the default black primary.
- **Why:** Requested: any button that adds something (`new`, `add`, `create`) should use the Gatherer accent blue `#229DC8`.
- **Verified locally (2026-11-15):** typecheck, lint, and build pass; the compiled CSS includes `.bg-brand`. A concurrent M3 body-test assertion was failing at the time and was fixed later the same day.
- **Where:** `components/ui/button.tsx`, `components/{leads,companies}/{*-workspace,*dialog,company-tags-dialog}.tsx`, `components/lists/{folder-dialog,list-dialog,list-panel}.tsx`, `components/templates/templates-workspace.tsx`.

## 2026-11-15 — Leads table refinements: folder icons, brown, avatars, compact header

- **Changed:** A collapsed folder's icon is now filled with its color; expanding returns it to the outline style. The small colored dot beside the folder name is gone.
- **Added:** A brown folder color (`#8a5a2b`) in the Color submenu. Migration `20261115172000_folder_color_brown.sql` replaces `folders_color_check` to include `'brown'` (no RLS/grant changes), applied to the linked project on 2026-11-15. Automatic assignment still hashes over the original ten hues, so existing automatic colors do not shift; brown is opt-in.
- **Added:** Circular contact avatars next to lead and company names. Person initials use the first and last name words ("Adam Wax" → "AW"); companies use the first letter ("Nardello & Co." → "N"). The pastel tone is an FNV-1a hash of the record id (`lib/contacts/avatar.ts`), so it is stable per record. `EditableCell` gained an optional `leading` slot and the whole cell stays click-to-edit.
- **Changed:** The People and Companies headers are compact: the title is `text-lg`, search sits in the same row as the title and Add button (label visually hidden), and the record count moved to the right of the list name ("Networking · 23 people"). The separate count sentence and search row are gone; both loading skeletons mirror the layout.
- **Why:** Requested folder-state clarity and a brown option, contact recognition in the tables, and more vertical room for the table.
- **Verified locally (2026-11-15):** lint, typecheck, **361 tests in 29 files** (14 avatar tests and new brown palette cases), and build pass. No authenticated browser check and no deploy; the code is uncommitted.
- **Where:** `components/lists/list-panel.tsx`, `lib/lists/folder-color{,.test}.ts`, `supabase/migrations/20261115172000_folder_color_brown.sql`, `lib/contacts/avatar{,.test}.ts`, `components/common/{contact-avatar,editable-cell,search-input}.tsx`, `components/{leads,companies}/{lead-columns,company-columns,*-workspace}.tsx`, `app/(app)/leads/**/loading.tsx`.

## 2026-11-15 — M3 Templates implemented (not yet merged or deployed)

- **Added:** Template CRUD at `/sequences/templates`. The list uses the compact header style (title and **Add template** top right) and a relaxed row layout under **Email template** / **Created** titles: a large template name with its subject on one truncated line beneath it, the created date, and a chevron that links the whole row into editing. There is no 3-dot menu and no open-rate column; Delete lives on the edit page. Editing uses dedicated routes (`/sequences/templates/new` and `/sequences/templates/[id]`).
- **Added:** The editor is a single email composer rather than separate fields. The template name sits above a mail-style card with a subject row, a formatting toolbar (bold, italic, underline, bulleted/numbered lists, link, image, undo/redo), a rich HTML body, and an **Insert attribute** popover at the bottom that lists each of the six attributes with an optional fallback field beside it. Images and links are inserted by URL (email cannot reference local files). There is deliberately **no preview**: the sequence wizard previews rendered emails and flags unresolved attributes in M5.
- **Added:** `lib/templates/render.ts`, the pure renderer shared by `/api/templates/preview` and the future sequence preview. It scans with `indexOf` (no regex), resolves the six spec §1.5 attributes, derives first/last name from `full_name`, and treats everything after the first pipe as the fallback (`{{a|b|c}}` → `b|c`). An empty value without a fallback and an unknown attribute render as empty text and are reported in `unresolved`; a raw token is never emitted, including when a fallback contains braces.
- **Added:** Shared schemas in `lib/templates/schema.ts` (name 200 single-line, subject 200 single-line, HTML body 20,000 that must contain text or an image), HTML-body helpers in `body.ts`, the created-date formatter in `format.ts`, the built-in sample lead in `sample.ts`, and the pure open-rate aggregator in `open-rate.ts`. TipTap (`@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/extension-image`) provides the composer.
- **Added:** `GET|POST /api/templates`, `PATCH|DELETE /api/templates/:id`, and stateless `POST /api/templates/preview` per spec §2.4, all owner-gated with no-store responses. New error codes `template_not_found` (404) and `template_in_use` (409) are added to `lib/supabase/pg-errors.ts` and `lib/api/error-copy.ts`.
- **Added:** Open rate, computed as distinct `messages` with `status = 'sent'` joined through `sequence_steps.template_id` against messages with any `type = 'open'` event. `probable_proxy` opens count, override steps still attribute to their template, and `rate` is `null` when nothing was sent. Hydration is four batched queries (100 ids per `.in()`), never per template, paged past the project's 1,000-row response cap. Nothing sends until M4, and the list does not display it yet.
- **Changed:** The `/sequences/templates` placeholder claiming milestone M6 is gone; every route boundary has its `loading.tsx`/`error.tsx`.
- **Fixed after review:** open-rate hydration pages every `.in()` batch, because Supabase silently caps responses at the project Max Rows (1,000) and a sequence with more sent messages would otherwise report a wrong rate. A fallback containing braces is treated as absent so a raw token can never be reassembled into rendered output, and `sample_lead: null` now means the default sample.
- **Why:** Spec §1.6 M3 — reusable openers and follow-ups with attribute personalization — with Ben's UI revision: a minimal Name/Created list and one email composer; attribute preview belongs to the sequence wizard.
- **Verified locally (2026-11-15):** lint, typecheck, **370 tests in 31 files** (new `templates/{render,schema,open-rate,body,format}` suites), and build pass; the route manifest lists `/api/templates`, `/api/templates/[id]`, and `/api/templates/preview`. Unauthenticated APIs return 401 and `/sequences/templates` redirects to `/login`. An authenticated Playwright run against the local dev server (temporary admin-minted session, revoked afterwards, template deleted) passed 16/16 checks: compact header, the name/body-opening/created/chevron row, bold/attribute/image insertion, HTML persistence, row-link edit, delete from the editor, and no horizontal overflow at 375px. **Not merged or verified on production; no new migration.**
- **Where:** `lib/templates/**`, `lib/supabase/templates.ts`, `app/api/templates/**`, `app/(app)/sequences/templates/**`, `components/templates/**`, `lib/supabase/pg-errors.ts`, `lib/api/error-copy.ts`, `package.json`.

## 2026-11-15 — Leads table and sidebar interaction polish

- **Changed:** The People/Companies segmented control animates a white pill between the tabs. The pill is measured from the active tab, transitions `transform`/`width` over 200ms, and is disabled under `prefers-reduced-motion`. A click moves it optimistically and the pathname resyncs it; both tab links use `prefetch`.
- **Changed:** Lead `full_name`, `email`, `company`, and `job_title` cells and company `name`, `location`, and `size` cells are click-to-edit. Enter or blur saves that one field through the existing `PATCH /api/leads/:id` or `PATCH /api/companies/:id` using the shared Zod schema; Escape cancels; a failure reverts the optimistic value and shows the API message. Saves call `router.refresh()`. URLs, sending status, tags, and the 3-dot dialogs are unchanged.
- **Added:** Rainbow folder colors. A folder without a stored color is hashed (FNV-1a) into a 10-hue static-class palette; the folder icon and dot use the color and nested list icons use a softer tint. The folder 3-dot menu now has a **Color** submenu with Automatic plus the 10 colors, and the choice is stored on the folder.
- **Added:** Migration `20261115165000_folder_color.sql` — additive nullable `folders.color text` plus a `folders_color_check` constraint over the 10 palette names. No table/RLS/grant changes; applied to the linked project on 2026-11-15. `PATCH /api/folders/:id` now accepts `{ color }` (or `{ color: null }` to return to Automatic), and `folderUpdateSchema` requires at least a name or a color.
- **Changed:** Table rows, headers, and footers use explicit `border-gray-200` horizontal rules, and every column after the first now has a gray vertical separator (`border-l`, first column excluded).
- **Changed:** Expanding or collapsing a folder slides its list group with a 150ms `grid-template-rows` transition; collapsed lists are `inert` and `aria-hidden`.
- **Changed:** Faster People/Companies switching. The server `redirect()` that canonicalized a missing or stale `?list_id` is gone; each page renders the resolved list on the first request and a client `CanonicalListUrl` rewrites the address bar with `history.replaceState` (no second request; `q`, `page`, and `page_size` are preserved). `next.config.ts` sets `experimental.staleTimes` to 30s for dynamic and static client-router entries, and the Companies loading boundary mirrors the People one.
- **Why:** Requested: animate the audience toggle, remove the extra 3-dot step for common edits, distinguish folders by color, soften the row rules, and reduce the perceived latency between the two tables.
- **Verified locally (2026-11-15):** `npm run lint`, `npm run typecheck`, **301 tests in 25 files**, and `npm run build` pass. No authenticated browser check and no deploy; the code changes are uncommitted (the `folders.color` migration is applied).
- **Where:** `components/app-shell/sub-nav.tsx`, `components/common/{editable-cell,canonical-list-url}.tsx`, `components/{leads,companies}/*`, `components/lists/{list-panel,folder-dialog}.tsx`, `components/ui/table.tsx`, `lib/lists/{types,schema,folder-color}*.ts`, `lib/supabase/folders.ts`, `app/(app)/leads/**`, `next.config.ts`, `supabase/migrations/20261115165000_folder_color.sql`.

## 2026-11-15 — M1 verified on production

- **Verified:** all three M1 criteria passed on the deployed Vercel app: owner email/password login succeeded; a temporary non-owner account was rejected with the generic error (then deleted); Supabase `disable_signup` is true and a public signup attempt returned 422; unauthenticated pages redirect and APIs return 401; the left nav expands 64px → 176px on hover, Settings is pinned at the bottom, the People/Companies sub-page column renders, and the mobile drawer opens; body font is Inter, `--brand` is `#229DC8`, and the 32px logo lockup renders.
- **Why:** M1 is done only when the deployed app passes its criteria, not just local checks.
- **Where:** production `main`; `proxy.ts`, `lib/auth/**`, `app/(auth)/login/**`, `app/(app)/layout.tsx`, `components/app-shell/**`, `app/layout.tsx`, `app/globals.css`; evidence in `Core Documentation/project_status.md`.

## 2026-11-15 — M2 verified on production

- **Verified:** all five M2 criteria passed on the deployed Vercel app with an authenticated Playwright run: folder/list create, rename, delete, and Unfiled display for both types; lead/company add and edit with blank optional fields; duplicate-email message; multi-list membership; all specified table columns; live search and no-match state; tag create/apply and case-insensitive reuse; company search; mobile Lists disclosure; and the list-delete warning. A temporary 5,000-lead seed rendered page 1 (50 rows) in 1.28s and page 100 in 1.03s, with search and no-match states working.
- **Fixed during verification:** blank Company/Job title (and company Location/Size) were rejected because the forms send `null`; the shared schemas now accept omitted/null/empty values, and the Companies header now reads "Company name" per spec. Both merged at `c5447e4` with regression tests.
- **Cleanup:** every seeded row/list/folder and all checklist test data were deleted with zero residue; the temporary admin-minted session was revoked.
- **Why:** M2 is done only when the deployed app passes its criteria, not just local checks.
- **Where:** production `main` with M2 at `c5447e4`; `lib/{leads,companies}/schema.ts`, `components/companies/company-columns.tsx`, `Core Documentation/project_status.md`.

## 2026-11-15 — M2 merged to main

- **Changed:** M2 (Leads and Companies) merged to `main` with `--no-ff` at `8366177`. The branch added list-scoped People and Companies pages, folder/list/member/lead/company/tag APIs, audience repositories, shadcn/ui + TanStack Table v8, the M2 audience indexes, the Inter theme, the segmented Leads sub-nav, and the searchable folder picker.
- **Verified:** the mandatory `feature-dev:code-reviewer` pass found no blocking findings; lint, typecheck, 285 tests in 24 files, and build pass. Local DB smoke tests and a cleaned-up 5,000-row timing are recorded in `project_status.md`.
- **Why:** M2 is the first real feature milestone and the data foundation for sequences and outreach.
- **Where:** `main` at `8366177`; `app/(app)/leads/**`, `app/api/{folders,lists,leads,companies,tags}/**`, `lib/{lists,leads,companies,api}/**`, `components/{common,lists,leads,companies,ui}/**`, `supabase/migrations/20261115140000_m2_indexes.sql`.
- **Fixed after merge:** blank optional lead/company fields were rejected by the shared Zod schemas because the form sends `null`; the schemas now accept omitted, `null`, and empty values (omitted PATCH fields stay untouched). The Companies header now reads "Company name" per spec. Both merged at `c5447e4` with regression tests.
- **Verified locally (2026-11-15):** an authenticated Playwright run against the local dev server passed all 22 M2 interactions (folder/list CRUD, multi-list lead save, duplicate email, edit, search, tags, company columns, mobile, list-delete warning). All test data was deleted afterward.
- **Later verified** on the deployed app on 2026-11-15 (see the entry above).

## 2026-11-15 — Create a folder from the new-list dialog

- **Changed:** The Folder field in the New list and Rename list dialogs is now a searchable combobox instead of a plain select. Typing filters folders case-insensitively; when no folder has that exact name, a "Create folder "<name>"" row appears and `POST /api/folders` creates it, selects it, and leaves the dialog open. Typing the name of an existing folder (ignoring case and surrounding space) selects it instead of creating a duplicate. The sidebar picks the new folder up because the panel refreshes the tree.
- **Added:** `components/ui/popover.tsx` (Radix popover, hand-copied in the existing shadcn style) and the pure helpers in `lib/lists/folder-picker.ts` (`mergePickerFolders`, `buildFolderPickerOptions`, `findFolderByExactName`) with tests in `lib/lists/folder-picker.test.ts`. `compareByName` is exported from `lib/lists/tree.ts` so the picker and the sidebar share one ordering.
- **Why:** Requested: when the right folder did not exist, there was no way to attach the list to it without cancelling the dialog and creating the folder first.
- **Verified locally (2026-11-15):** lint, typecheck, **285 tests in 24 files**, and build pass. No authenticated browser check and no deploy.
- **Where:** `components/lists/{list-dialog,list-panel}.tsx`, `components/ui/popover.tsx`, `lib/lists/{folder-picker,folder-picker.test,tree}.ts`.

## 2026-11-15 — Leads mini-nav merges People/Companies with the list tree

- **Changed:** The Leads sub-nav is now one column: People and Companies sit side by side as a segmented control, and the folder/list tree (with the new-folder and new-list buttons) renders directly beneath them. The page supplies that panel to the app shell through a new `SidebarSlot` portal (`components/app-shell/sidebar-slot.tsx`), so the fetch stays in the page. On mobile, People/Companies stay side by side and the panel sits behind a "Lists" disclosure.
- **Changed:** The old in-content `ExplorerLayout` sidebar is gone; the People and Companies tables now use the full content width, with a tighter header, full-width search placement, and roomier table cells/headers.
- **Fixed:** Dialog and alert-dialog overlays no longer dim the page black; the page stays white behind a dialog. Dialog, alert-dialog, dropdown-menu, and select surfaces are explicitly white (`bg-white`) instead of relying on theme tokens, so a stale/missing token can no longer render a transparent popup.
- **Why:** Requested UI cleanup: fewer stacked sidebars, horizontal audience tabs, no gray screen wash, opaque popups.
- **Where:** `components/app-shell/{sub-nav,nav-config,sidebar-slot}.tsx`, `components/app-shell/app-shell.tsx`, `components/{leads,companies}/*`, `components/lists/list-panel.tsx`, `components/ui/{dialog,alert-dialog,dropdown-menu,select,button,table}.tsx`, `components/common/data-table.tsx`, `app/(app)/layout.tsx`, `app/(app)/leads/companies/page.tsx`; removed `components/lists/explorer-layout.tsx`.

## 2026-11-15 — Application font changed to Inter

- **Changed:** The app typeface is Inter instead of Outfit. `app/layout.tsx` loads Inter at weights 300/400/500/600/700 through `next/font/google` with the `--font-inter` variable, and `app/globals.css` points `--font-sans` and the `body` stack at it. Weight roles are unchanged: light → 300, normal → 400, medium → 500, bold → 700; 600 is loaded because `font-semibold` is used in existing components.
- **Why:** Requested design change; Inter replaces Outfit as the only typeface.
- **Where:** `app/layout.tsx`, `app/globals.css`; design references updated in `Core Documentation/CLAUDE.md`, `gatherer-project-spec.md` (§1.4, M1 criteria, §2.1), `project_status.md`, and `docs/reference/auth.md`. The spike console's `font-mono` code/ID styling is unchanged.

## 2026-11-15 — M2 Leads and Companies implemented (local, uncommitted)

- **Added:** List-scoped People (`/leads`) and Companies (`/leads/companies`) screens behind `requireOwner()`, with folder/list trees, folder and list dialogs, inline lead/company forms, company tags, debounced server-side search, and paginated TanStack Table v8 tables. Add lead requires at least one list; Add company adds to the selected list; deleting a list warns that records only in that list become unreachable.
- **Added:** Owner-gated route handlers under `app/api/{folders,lists,leads,companies,tags}/**`: folder/list CRUD, list-member add/remove, lead CRUD, company CRUD, tag get-or-create, and company tag add/remove. Every method calls `apiOwnerGate()` and returns `json`/`apiError` with `no-store`; Postgres failures map through `DataError`/`statusForDataError`, with `invalid_list`/`invalid_folder` treated as 400.
- **Added:** Audience repositories `lib/supabase/{folders,lists,leads,companies,tags,pg-errors}.ts` and pure modules `lib/{lists,leads,companies}/**`, `lib/api/{owner,responses}.ts`, `lib/pagination.ts`, `lib/validation/url.ts`, and `lib/utils.ts`. Lead rows are hydrated with all `list_ids` and a sending status derived from the latest enrollment; company rows are hydrated with tags and all `list_ids`.
- **Added:** shadcn/ui primitives (hand-copied; the CLI failed with `EALLOWSCRIPTS`), `components.json`, `@tanstack/react-table` ^8.21.3, `radix-ui`, `lucide-react`, `class-variance-authority`, `clsx`, `tailwind-merge`, and `tw-animate-css`. `app/globals.css` gains shadcn CSS variables while keeping `#229DC8` as the brand/ring color.
- **Added:** Migration `20261115140000_m2_indexes.sql` — additive indexes only: `lead_list_members(list_id, lead_id)`, `company_list_members(list_id, company_id)`, `lists(folder_id)`, `company_tags(tag_id)`, unique `tags(lower(name))`, and `leads`/`companies` `(created_at desc, id desc)`. No table, RLS, or grant changes. Applied to the linked project on 2026-11-15.
- **Why:** M2 turns the M1 shell into working audience screens and establishes the list-scoped navigation, shared Zod/API/repository patterns, and shadcn/TanStack UI that later milestones reuse. It remains local-only until committed, reviewed, and deployed.
- **Decision:** Strict lists-only UX — no All/Unlisted view; every page selects a list (or the first list in the tree). Lead create requires 1–50 unique `list_ids`; company create requires a `list_id`. Leads and companies remain separate audiences (`lists.type`), and search/pagination are server-side.
- **Decision:** Multi-step writes use sequential Supabase queries with best-effort compensating deletes rather than a database RPC or transaction. Lead membership reconciliation adds before removing so a failure never leaves a lead with no lists; tag names are normalized and compared case-insensitively in JS, with the `lower(name)` unique index resolving concurrent creates.
- **Verified locally (2026-11-15):** lint, typecheck, **275 tests in 23 files**, and build pass. Unauthenticated APIs return 401 and `/leads` redirects to `/login`; a direct PostgREST smoke test of the lead/company joins and comma/`%` search passed and was cleaned up; a 5,000-row temporary seed measured page 1 at 193ms, the last page at 85ms, and search at 95ms, then all rows/lists/folders were deleted with zero residue. **Not verified:** no authenticated browser check and no Vercel deploy of M2. M2 is in progress, not done.
- **Where:** `app/(app)/leads/**`, `app/api/{folders,lists,leads,companies,tags}/**`, `components/{common,lists,leads,companies,ui}/**`, `lib/{api,lists,leads,companies}/**`, `lib/supabase/**`, `lib/pagination.ts`, `lib/validation/url.ts`, `lib/utils.ts`, `components.json`, `app/globals.css`, `package.json`, `supabase/migrations/20261115140000_m2_indexes.sql`.

## 2026-11-15 — /git-main requires the code reviewer; guard skips background entries

- **Added:** `/git-main` always delegates the branch diff to `feature-dev:code-reviewer`; an unavailable, erroring, or unusable reviewer report fails the review, and the pass/fail report must include the reviewer result. `Agent` was added to the command's allowed tools.
- **Fixed:** The git guard skips background transcript entries by their structural `origin.kind` (`task-notification` and `peer`) as well as by text prefix (`<task-notification>`, subagent hand-backs, peer messages). A task notification arriving between `/git-main` and the merge previously revoked approval and failed closed.
- **Fixed:** Human-origin prompts are never skipped, so a typed message that begins with a skipped prefix still revokes approval instead of falling back to an older `/git-main` approval.
- **Why:** A post-merge review of the guard found both gaps; the reviewer pass is now mandatory, so `/git-main` gets an independent read of every branch.
- **Where:** `.claude/commands/git-main.md`, `.claude/hooks/git-guard.mjs`, `Core Documentation/CLAUDE.md`.

## 2026-11-15 — Hard git guard: commits and pushes are user-only

- **Added:** One `PreToolUse` hook on `Bash`/`PowerShell`, `.claude/hooks/git-guard.mjs`, wired in `.claude/settings.local.json`. It blocks `git commit`, `push`, `merge`, `rebase`, `pull`, `reset --hard`, `checkout`/`switch`, `restore`, `clean`, `update-ref`, `reflog expire`, `remote` changes, branch or tag creation/deletion, and `gh pr`/`gh release` mutations unless the latest user prompt in the session transcript is `/git-branch` or `/git-main`. No tokens, files, or timers: the typed command is the approval, and it stops applying as soon as Ben types something else.
- **Why:** Work was being committed and pushed — including directly to `main` — without Ben running the command himself. Instructions alone had not held; the guard makes it mechanical rather than advisory.
- **Where:** `.claude/settings.local.json` (git-ignored, personal), `.claude/hooks/git-guard.mjs`, `CLAUDE.md`, `Core Documentation/CLAUDE.md`.

## 2026-11-15 — Favicon from the logo mark

- **Added:** `app/icon.png` (512×512) and `app/apple-icon.png` (180×180) — the caveman mark cropped from the left of `public/Gatherer Caveman Logo (1).png`, with the white background removed and the mark recolored to the exact brand blue `#1C8EBD` sampled from the source.
- **Why:** The browser tab had no identity; the wordmark is omitted so the mark stays legible at 16–32px. Next.js file conventions emit `<link rel="icon">` and `<link rel="apple-touch-icon">` automatically, so no metadata change was needed.
- **Where:** `app/icon.png`, `app/apple-icon.png`.

## 2026-11-15 — M1 merged to main

- **Changed:** M1 (single-owner Supabase Auth, login, authenticated app shell/nav, Outfit theme, auth deep dive, and the grants-hardening migration) merged to `main` with `--no-ff` at `59f7e88`. The browser-review refinements merged at `e589349`; the repository README moved back to the root in the working tree.
- **Why:** M1 replaces the temporary spike gate with the real owner login and establishes the shell, navigation, and visual identity later milestones build on. It is merged but not production-verified.
- **Where:** `main`, `app/(auth)/**`, `app/(app)/**`, `components/app-shell/**`, `proxy.ts`, `lib/auth/**`, `lib/supabase/server.ts`, `Core Documentation/docs/reference/auth.md`, `README.md`.

## 2026-11-15 — M1 nav refinements from browser review

- **Changed:** The left nav no longer has a collapse toggle; it expands on hover and collapses when the pointer leaves, including after a mouse click. Keyboard focus still expands it (window-level input-modality tracking), so tabbing in works without pinning it open after a click.
- **Changed:** Width and motion: expanded rail/drawer narrowed from `w-60` to `w-44` (11rem), enough for the longest label plus a small margin; the expand/collapse transition is 300ms `ease-in-out` with labels animating `max-width`/`opacity` instead of mounting abruptly.
- **Changed:** The logo is one `h-8` image in an overflow-hidden wrapper that animates from `w-6` (caveman mark) to `w-24` (full 3:1 lockup), so the icon no longer shrinks when expanded; the wordmark slides in at constant icon size.
- **Changed:** Nav labels use `text-base leading-5` to match the 20px icons; the owner email is no longer displayed in the rail or mobile header; Sign out moved out of the rail into a new Account section on the Settings page.
- **Why:** Browser review of M1 found the toggle unnecessary, the expansion too abrupt and too wide, the logo shrinking, the text/icons mismatched, and the email/sign-out misplaced.
- **Where:** `components/app-shell/left-nav.tsx`, `logo.tsx`, `app-shell.tsx`, `app/(app)/layout.tsx`, `app/(app)/settings/page.tsx`.

## 2026-11-15 — M1 auth, app shell, nav, and Outfit theme (in progress)

- **Added:** Single-owner Supabase Auth on `@supabase/ssr` 0.12.7. `lib/supabase/server.ts` creates the per-request client; `lib/supabase/cookie-options.ts` sets httpOnly, SameSite=Lax auth cookies. `lib/auth/` holds the pure owner allowlist (`owner.ts`), safe `next` validation (`redirect.ts`), the shared Zod login schema (`schema.ts`), the `signIn`/`signOut` server actions (`actions.ts`), and the server-only `getOwner()`/`requireOwner()` helpers (`current-user.ts`). A non-owner account is signed out and rejected after a valid password check. No browser Supabase client is used in M1.
- **Added:** Root `proxy.ts` (Next 16 Proxy, Node runtime) protects application pages and APIs. Pages redirect to `/login?next=<path>`; APIs return a JSON 401 with `no-store`; `/login`, `/api/cron/*`, `/api/mailboxes/callback`, and future recipient endpoints stay public. The proxy is optimistic only: the `(app)` layout and every mutating handler re-check the owner because service-role writes bypass RLS.
- **Added:** `/login` under `app/(auth)/` — a single email + password card with a generic invalid-credentials message, no signup or account switching. The authenticated route group `app/(app)/` renders placeholder pages for Leads, Sequences, Finder, and Settings behind `requireOwner()`. The M0 `/spike` console now also requires the owner session in addition to its `CRON_SECRET` gate, and is kept until the day-8 sign-off.
- **Added:** The left-nav app shell (`components/app-shell/**`): icon rail that expands on hover or keyboard focus, the logo lockup revealing its wordmark only when expanded, Settings gear pinned at the bottom, a second sub-page column, and a mobile drawer. Sign-out lives on the Settings page. No shadcn/ui or TanStack Table in M1.
- **Added:** Outfit via `next/font/google` at weights 300/400/500 with `display: "swap"` and the `--font-outfit` variable on `<body>`; Tailwind v4 `@theme` tokens `--color-accent: #229dc8` and `--color-accent-hover: #1b87ae`. The M0 console's hard-coded colors are unchanged.
- **Added:** [`docs/reference/auth.md`](docs/reference/auth.md) — login and sign-out sequences, the proxy public/protected contract, the owner allowlist and authoritative check, session/cookie failure modes, the spike-gate transition, and local/production verification runbooks.
- **Added:** `supabase/migrations/20261115120000_m1_auth_hardening.sql` — revokes write privileges from `anon`/`authenticated` and keeps `SELECT` for `authenticated`. Applied to the linked project on 2026-11-15 and verified with `has_table_privilege`: authenticated SELECT only, no writes, and no anon access.
- **Why:** M1 replaces the temporary spike gate with the real single-owner login and establishes the shell, navigation, and visual identity every later milestone builds on.
- **Where:** `proxy.ts`, `lib/auth/**`, `lib/supabase/server.ts`, `lib/supabase/cookie-options.ts`, `app/(auth)/**`, `app/(app)/**`, `components/app-shell/**`, `app/layout.tsx`, `app/globals.css`, `lib/env.ts`, `package.json`, `supabase/migrations/20261115120000_m1_auth_hardening.sql`, `Core Documentation/docs/reference/auth.md`, `reference_docs.md`, `Core Documentation/CLAUDE.md`, `project_status.md`, `Core Documentation/README.md`.
- **Verified locally (2026-11-15):** `npm run lint`, `npm run typecheck`, `CI=1 npm test` (161 tests in 12 files), and `npm run build` pass. Unauthenticated pages redirect to `/login?next=...`, protected APIs return JSON 401, `/login` renders, the OAuth callback and cron stay public, and static assets serve. **Not verified:** owner/non-owner sign-in in a browser, the nav/theme interactions visually, or any production Vercel check. M1 is in progress, not done.

## 2026-11-15 — M0 merged to `main`; README moved and trimmed

- **Changed:** The M0 branch was reviewed and merged to `main` with `--no-ff` (merge commit `4dba866`) and pushed. The branch is kept locally and on `origin` at `ea6d6c7`, whose tip is an ancestor of `main`.
- **Changed:** `README.md` moved into `Core Documentation/` and now covers the project, stack, layout, documentation index, roadmap, security model, and workflow only. It no longer contains install, environment, Supabase, or application-run instructions; the setup checklist remains the setup reference.
- **Why:** The repository is single-user; the README is an overview, not a setup guide. Keeping the branch preserves the reviewed backup.
- **Where:** `main`, `Core Documentation/README.md`, `Core Documentation/CLAUDE.md`, `project_status.md`.
- **Not verified:** not deployed to Vercel; M0 production and day-8 token checks remain.

## 2026-11-15 — Pre-merge fixes: poll cursor progress and ambiguous sends

- **Fixed:** `lib/spike/check-mailbox.ts` now advances the history cursor to the last fully inspected `history.list` record, so a backlog larger than the per-run cap continues on the next poll instead of replaying the same first batch. Whole records are processed together, so the cursor can never move past a partially handled record. `listHistory` preserves record ids, and `listRecentMessageRefs` paginates.
- **Fixed:** the expired-history fallback no longer advances the cursor before the recent sweep completes. A failed or truncated sweep leaves the old cursor in place, so the next poll retries instead of silently skipping messages. The sweep is paginated up to the ref cap.
- **Fixed:** the spike console treats a lost, timed-out, or unparseable send response as "status unknown" and requires an explicit "I checked Gmail Sent" confirmation before another send. Previously a lost response looked like a definite failure, and a retry could deliver a duplicate email.
- **Fixed:** a reconciled ambiguous send now reports `persisted: false` when saving the Gmail ids fails, so the console shows its do-not-resend warning instead of success.
- **Added:** `lib/gmail/history-slice.ts` and its tests cover the record-boundary selection that gives the cursor forward progress.
- **Changed:** corrected the poll-truncation copy and a duplicated "bounces." line in the console.
- **Where:** `lib/spike/check-mailbox.ts`, `lib/gmail/client.ts`, `lib/gmail/types.ts`, `lib/gmail/history-slice.ts`, `app/spike/dashboard.tsx`, `app/api/spike/send/route.ts`, tests.

## 2026-11-15 — Automatic reply/bounce polling; M0 verified locally

- **Added:** `POST /api/cron/poll` — Supabase `pg_cron` calls it every five minutes with `Authorization: Bearer $CRON_SECRET` (constant-time check in `lib/cron/auth.ts`). It runs the shared `checkMailbox` logic (`lib/spike/check-mailbox.ts`) for every active mailbox, up to 50 new messages each, and records replies and bounces on `spike_sends`. A paused or invalid mailbox is reported without stopping the others.
- **Changed:** The `/spike` console refreshes itself every minute and on tab focus; "Check history" became "Check now" and is only a convenience. Reply and bounce tracking no longer depends on a manual click.
- **Added:** `lib/cron/auth.test.ts`; the suite is now 130 tests in 8 files.
- **Fixed:** `messages.send` is never retried automatically; ambiguous failures reconcile against Gmail by RFC 822 Message-ID and otherwise return 202 with a "status unknown, do not resend" warning. History checks that hit the message cap leave the cursor unadvanced (`truncated`). Vacation auto-replies are classified `ignore`, not `reply`. The GET unlock variant was removed so `CRON_SECRET` never appears in a URL.
- **Fixed:** local OAuth now uses the localhost redirect URI, which was registered in Google Cloud after `redirect_uri_mismatch`; the connect route refuses a mismatched redirect origin in development with an actionable error.
- **Verified locally (2026-11-15):** both mailboxes completed OAuth; a test email arrived; a reply was matched to the correct thread; a bounce was detected. Not verified on production; the day-8 check has not run.
- **Where:** `app/api/cron/poll/`, `lib/spike/check-mailbox.ts`, `lib/cron/`, `app/spike/dashboard.tsx`, `app/api/spike/*`, `README.md`, `Core Documentation/`.

## 2026-11-15 — `/git-main` merges only the newest change branch

- **Changed:** `.claude/commands/git-main.md` now merges exactly one branch: the branch named by the user, otherwise the newest unmerged local branch whose name ends in `-YYYY-MM-DD-HHMMSS` (the most recent `/git-branch` output). It no longer falls back to whichever branch is checked out, and it stops instead of guessing when no matching branch exists.
- **Why:** The normal flow is `/git-branch` immediately followed by `/git-main`; selecting the newest change branch removes the chance of merging an unrelated branch.
- **Where:** `.claude/commands/git-main.md`, `README.md`, `Core Documentation/CLAUDE.md` (Slash Commands), `project_status.md`.

## 2026-11-15 — `/git-branch` names branches after the change

- **Changed:** `.claude/commands/git-branch.md` now names branches `<change-slug>-<YYYY-MM-DD-HHMMSS>`, for example `milestone-0-2026-11-15-143205`, instead of `wip/<timestamp>`. The slug comes from the user's note or the diff, includes the milestone when applicable, and is never date-only. The command reuses a branch only when its slug matches; otherwise it asks whether to continue on the current branch or create a new one. The timestamp moves to the suffix so branches stay unique and the start time stays visible.
- **Why:** A descriptive branch name shows what the work is at a glance, while the timestamp preserves the safety and uniqueness of the old scheme.
- **Where:** `.claude/commands/git-branch.md`, `README.md`, `Core Documentation/CLAUDE.md` (Slash Commands), `project_status.md`.

## 2026-11-15 — M0 Gmail spike implemented; docs moved under `Core Documentation/`

- **Added:** The M0 Gmail connection spike. `lib/gmail/` covers OAuth (`oauth.ts`), Gmail REST calls (`client.ts`), MIME/RFC 822 construction (`mime.ts`), history expiry and de-duplication (`history.ts`), message classification (`classify.ts`), spike matching (`match.ts`), typed errors, and shared types. `lib/crypto/` covers the AES-256-GCM token envelope (`v1:<iv>:<tag>:<ciphertext>`, AAD `gatherer:refresh-token:v1`), the lazily parsed server key, and the HMAC spike-gate token. `lib/spike/` holds the gate check, the 60-second access-token cache that pauses a mailbox on `invalid_grant` or a decryption failure, and Zod schemas. `lib/supabase/` holds the service-role client and mailbox/spike-send data access.
- **Added:** Routes, all Node runtime and force-dynamic: `GET /api/mailboxes`, `GET /api/mailboxes/connect`, `GET /api/mailboxes/callback`, `GET|POST /api/spike/unlock`, `POST /api/spike/send`, `GET /api/spike/check`, `POST /api/spike/token-status`, plus the `GET /spike` console page and its client components. Everything except the OAuth callback requires an HMAC-signed `gatherer_spike` cookie derived from `CRON_SECRET`; the callback uses a 10-minute state cookie instead. `CRON_SECRET` therefore temporarily unlocks the console in M0 and is not otherwise used until the M4 cron endpoints.
- **Added:** Migration `20261115054837_m0_spike.sql` (applied to the linked project): additive `mailboxes.token_issued_at` and the temporary `spike_sends` table with owner-only RLS and a SELECT grant to `authenticated`. `spike_sends` is folded into `messages` or dropped at M4.
- **Added:** The Next.js 16.4.6 App Router scaffold: `app/`, `lib/`, `dev`/`build`/`start`/`lint`/`typecheck`/`test`/`test:watch` scripts, Tailwind v4 through Turbopack, ESLint, and Vitest using native tsconfig paths. shadcn/ui and TanStack Table are not installed; they remain planned for M1/M2.
- **Added:** 124 unit tests across 7 files covering the token cipher, spike gate, OAuth URL/response handling, MIME building, history expiry, classification, and matching. `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` pass locally.
- **Changed:** The living documents moved into `Core Documentation/` (folder name contains a space); `README.md` moved to the repository root, and a root `CLAUDE.md` shim points at `Core Documentation/CLAUDE.md`. Feature deep dives now live in `Core Documentation/docs/reference/`.
- **Added:** [`docs/reference/gmail-oauth.md`](docs/reference/gmail-oauth.md) — the first feature deep dive: OAuth sequence and redirect matrix, token envelope and key immutability, mailbox lifecycle and pause reasons, access-token cache, history cursor and 404 fallback, classifier precedence, bounce-matching rationale, spike gate, temporary schema, M4/M6 reuse, day-8 runbook, and security notes.
- **Why:** M0 is the gate before any feature work. The spike proves OAuth, send, reply detection, bounce detection, and refresh-token survival in one throwaway console.
- **Where:** `app/`, `lib/`, `supabase/migrations/20261115054837_m0_spike.sql`, `package.json`, config files, `Core Documentation/`, `README.md`.
- **Not verified:** No mailbox has completed OAuth, no test email has been sent, no reply or bounce has been observed, this code is not deployed to Vercel production, and the day-8 refresh-token check has not run. M0 is in progress, not done.

## 2026-11-15 — Next.js App Router scaffold

- **Added:** `app/layout.tsx`, `app/page.tsx`, `app/globals.css`, `next.config.ts`, `eslint.config.mjs`, `tsconfig.json`, and `dev`/`build`/`start`/`lint`/`typecheck`/`test` scripts in `package.json`. The root page redirects to `/spike`.
- **Why:** The application layer is the remaining prerequisite for M0.
- **Where:** the paths above; `README.md`, `CLAUDE.md` (Current state), `project_status.md`, `architecture.md` (then-current gaps section).

## 2026-11-15 — README added

- **Added:** `README.md` — the repository entry point: product summary, early-build status, stack, layout, environment variables, local and Supabase setup, documentation index, M0–M8 roadmap, security model, and project commands.
- **Why:** The repository had no entry point for a new session or reader; the README states plainly that feature work has not started and M0 is next.
- **Where:** `README.md`, `CLAUDE.md` (Current state), `project_status.md`.

## 2026-11-15 — Git workflow commands `/git-branch` and `/git-main`

- **Added:** `.claude/commands/git-branch.md` — stages all work, guards against credential files, secrets on added lines, and files over 5 MB, commits with a message written from the diff, and pushes to a dated `wip/<YYYY-MM-DD-HHMMSS>` branch. Reuses an existing `wip/` branch, asks before branching from unrelated work, never commits to or pushes the default branch, and never force-pushes.
- **Added:** `.claude/commands/git-main.md` — requires a clean tree, a pushed branch with no unpushed commits, and nothing already merged. Reads the full `<base>...<branch>` diff and branch history, blocking the merge on bugs, unhandled errors, secrets, or broken project invariants; runs `lint`, `typecheck`, `test`, and `build` when those scripts exist. On a clean review it fast-forwards local `<default>`, merges with `--no-ff`, pushes, and keeps the branch locally and on `origin`.
- **Why:** Restores the removed git workflow as project commands matching the current flow: a dated branch per work session and a reviewed, non-destructive merge to `main`.
- **Where:** `.claude/commands/git-branch.md`, `.claude/commands/git-main.md`, `CLAUDE.md` (Slash Commands), `project_status.md`.

## 2026-11-14 — Local git and review tooling removed

- **Removed:** `.claude/agents/code-reviewer.md`, `.claude/commands/git-acp.md`, `.claude/commands/git-branch.md`, `.claude/commands/git-main.md`, `.claude/hooks/secret-blocker.js`, `.claude/hooks/auto-code-review.js`, `.githooks/pre-commit`, and `.githooks/pre-merge-commit`. `.claude/settings.json` is empty; `/change-docs` remains the only project command.
- **Why:** Ben removed the local review and git-command tooling; the repository keeps only the documentation workflow.
- **Where:** the paths above.

## 2026-11-14 — `/git-acp` restored for tiny changes directly on main

- **Changed:** `.claude/commands/git-acp.md` — restored as the tiny-change path: stages, commits, and pushes directly to `main`/`master` for a genuinely small change (roughly ≤10 files and ≤150 lines: docs, config, tooling, one-line fixes). It refuses a non-`main`/`master` branch, a clean tree, or a secret/build artifact, and a larger diff stops unless Ben explicitly approves. It fast-forwards from `origin/<base>` before committing and never force-pushes.
- **Why:** `/git-branch` + `/git-main` is the right ceremony for feature and milestone work but overkill for a one-line docs or config change. This restores the short path with explicit size and branch guardrails.
- **Where:** `.claude/commands/git-acp.md`, `CLAUDE.md` (Slash Commands), `changelog.md`, `project_status.md`.

## 2026-11-14 — Auto Code Review is a git pre-commit/pre-merge-commit gate

- **Changed:** The gate is now a git `pre-commit`/`pre-merge-commit` hook (`.githooks/pre-commit` and `.githooks/pre-merge-commit` → `.claude/hooks/auto-code-review.js --pre-commit`), enabled with `git config core.hooksPath .githooks`. Git supplies the exact staged index, so there is no shell command parsing: `cd`, wrappers, launchers, heredocs, `-a`, pathspecs, and every shell variant behave. An unreviewed commit is blocked with its fingerprint; Claude runs `code-reviewer` over `git diff --cached`, reports the findings to Ben, and — only with no Blocker or High — runs `--mark-reviewed <fingerprint>` before retrying.
- **Changed:** The fingerprint is the staged diff plus the sorted staged paths. `AUTO_REVIEW_SKIP=1 git commit ...` and `node .claude/hooks/auto-code-review.js --mark-reviewed --force` are explicit manual overrides; `git commit --no-verify` also bypasses the hook.
- **Changed:** `/git-branch` step 3 and `/git-acp` step 5 defer to the pre-commit gate and document the marker flow.
- **Why:** reviewing after every turn spent tokens when nothing was going to be committed, and parsing shell text to find commits produced an endless edge-case surface. The commit boundary is where a review protects the output, and Git already knows the exact content.
- **Where:** `.githooks/pre-commit`, `.githooks/pre-merge-commit`, `.claude/hooks/auto-code-review.js`, `.claude/commands/git-branch.md`, `.claude/commands/git-acp.md`, `CLAUDE.md` (Conventions), `project_status.md`.

## 2026-11-14 — `/git-acp` split into `/git-branch` and `/git-main`

- **Added:** `.claude/commands/git-branch.md` — creates or reuses a feature/milestone branch, then stages everything, writes a message from the diff, commits, and pushes to that branch. Milestone branches are named `<Mn>-<Heading-In-Title-Case>` from spec §1.6 (e.g. `M2-Leads-Companies`); other work uses `feature/`, `chore/`, or `fix/` prefixes. It never commits to or pushes `main`.
- **Added:** `.claude/commands/git-main.md` — the only path to `main`. It refuses a dirty tree or a branch with nothing ahead of `main`, runs `npm run lint`, `npm test`, and `npm run build` when those scripts exist, and audits every spec §1.6 checkbox for the branch's milestone as PASS / FAIL / UNVERIFIED with evidence. Any FAIL blocks the merge. On pass it fast-forwards `main`, merges with `--no-ff`, pushes, and deletes the local and remote branch.
- **Changed:** `/git-acp` was superseded by the two commands for feature work, then restored as the tiny-change path; it no longer pushes an arbitrary checked-out branch.
- **Changed:** Both commands were hardened after their first review. `main`, `master`, and `HEAD` are refused as branch names; detached `HEAD` and origin-only branches are handled explicitly; `/git-main` requires local and `origin/<branch>` to agree and refuses unaudited local `main` commits; Code Reviewer Blocker or High findings and `Needs fixes` verdicts block the merge; lint, test, and build are tracked separately; and the remote branch is deleted only after `merge-base --is-ancestor` confirms its tip is in `main`.
- **Why:** Committing straight to `main` made every save a release. Work now lands on a branch named for its milestone, and `main` only moves after an explicit audit of the branch against the spec.
- **Where:** `.claude/commands/git-branch.md`, `.claude/commands/git-main.md`, `CLAUDE.md` (Slash Commands, Subagents), `project_status.md`.

## 2026-11-14 — Code Reviewer subagent

- **Added:** `.claude/agents/code-reviewer.md` — a read-only subagent that reviews a finished chunk with fresh eyes against the project's principles (never double-send; never email someone who replied, bounced, or unsubscribed; opens are a soft signal; nothing enters Leads without a click; swappable finder) plus the architecture and security rules. Reports ranked findings with `file:line`, the principle violated, and a concrete failure scenario; never edits.
- **Added:** "Subagents" section in `CLAUDE.md`.
- **Why:** Review should test the code against the spec's actual invariants, not general code taste, and should run before a chunk is committed.
- **Where:** `.claude/agents/code-reviewer.md`, `CLAUDE.md`, `changelog.md`.

## 2026-11-14 — Secret Blocker hook

- **Added:** `.claude/hooks/secret-blocker.js`, a `PreToolUse` hook registered in `.claude/settings.json` for `Read|Edit|Write|MultiEdit|NotebookEdit|Grep|Bash|PowerShell`. It denies reading or editing credential files (`.env`, key/keystore files, `credentials.json`, cloud credential files), writing content matching high-confidence key patterns, shell commands that name a `.env` file or dump the environment, and git commits with a credential file staged. `.env.example` / `.env.sample` / `.env.template` and the hook's own source are allowlisted.
- **Why:** Gmail refresh tokens, the Supabase service key, and the AI provider keys live in `.env`; the hook keeps them out of transcripts and commits. The hook registration uses `onFailure: "block"`, so a broken hook fails closed.
- **Where:** `.claude/hooks/secret-blocker.js`, `.claude/settings.json`, `CLAUDE.md` (Conventions).

## 2026-11-14 — `/change-docs` slash command

- **Added:** `.claude/commands/change-docs.md` — after code changes, updates `CLAUDE.md`, `project_status.md`, and `changelog.md` from the actual diff and git history. Edits are minimal, and each file keeps its own scope: timeline, snapshot, standing instructions.
- **Added:** Row and usage note in `CLAUDE.md`'s Slash Commands section.
- **Why:** Keeps the three living documents accurate without re-deriving what changed each time. `CLAUDE.md` accuracy matters most because it loads into every future session.
- **Where:** `.claude/commands/change-docs.md`, `CLAUDE.md`, `changelog.md`.

## 2026-11-14 — GitHub repository renamed to lowercase `gatherer`

- **Changed:** The GitHub repository is `benkronfeld/gatherer` (lowercase). Every push previously printed a redirect warning from the old capitalized URL; the `origin` remote and the setup entry below now use the current link.
- **Why:** GitHub redirects the old `Gatherer` path, so pushes succeeded but logged noise. Pointing at the canonical URL removes the redirect and the chance of it breaking.
- **Where:** `.git/config` (`origin` remote), `changelog.md`.
- **Note:** `supabase/config.toml`'s `project_id = "Gatherer"` is the Supabase CLI's local project label, not a GitHub reference — left unchanged on purpose.

## 2026-11-14 — `/git-acp` slash command

- **Added:** Project slash command `.claude/commands/git-acp.md` — stages all changes, writes a commit message from the diff (or from an optional argument note), commits without skipping hooks, and pushes the current branch to GitHub. Refuses to stage secrets or build output.
- **Added:** "Slash Commands" section in `CLAUDE.md` documenting the command and how to invoke it.
- **Why:** One repeatable save-and-push step instead of ad-hoc git sequences.
- **Where:** `.claude/commands/git-acp.md`, `CLAUDE.md`.

## 2026-11-14 — Documentation baseline and initial schema

- **Added:** Initial Supabase migration `20261114052317_initial_schema.sql` — all enums, tables, partial indexes, RLS on every app table, `app_owner` + `is_owner()`, SELECT-only grants for `authenticated`, and the seeded `settings` row. Source: spec §2.3, §2.5.
- **Added:** Caveman logo at `public/Gatherer Caveman Logo (1).png`.
- **Added:** `CLAUDE.md`, `architecture.md`, `changelog.md`, `project_status.md`, `reference_docs.md`.
- **Changed:** `gatherer-setup-checklist.md` marked sections A–G and verification items DONE.
- **Why:** Complete the one-time infrastructure setup and establish the documentation set before feature work.
- **Where:** `supabase/migrations/`, `public/`, repo root.
- **Open:** The migration, `public/`, and the documentation files were untracked at the time of writing.

## 2026-11-12 — Repository, Supabase, and Vercel setup

- **Added:** Supabase CLI configuration (`supabase/config.toml`, project_id `Gatherer`), `.env.example` with variable names only, `.gitignore` covering `.env`, Next.js output, Vercel, and Supabase local state.
- **Added:** Initial deploy pipeline — GitHub `benkronfeld/gatherer` → Vercel, production branch `main`; commit `5c9fd89` ("Vercel Production").
- **Changed:** Checklist records Next.js/TypeScript/Tailwind/shadcn scaffolding as complete (§G) and all accounts/keys provisioned (§A–F). The scaffold itself is **not present in the repository** as of 2026-11-14.
- **Why:** Establish hosting, database, auth, Google OAuth, and API accounts before M0.
- **Where:** `package.json` (Supabase CLI dev dependency), `supabase/config.toml`, `.env.example`, `.gitignore`.

## 2026-11-05 — Project spec baseline

- **Added:** `gatherer-project-spec.md` — MVP PRD (goals, non-goals, UX, M0–M8 milestones) and engineering design (stack, architecture, schema, API, security, AI pipeline, scheduler jobs, risks).
- **Why:** Single source of truth for product and engineering decisions before building.
- **Where:** `gatherer-project-spec.md`.
