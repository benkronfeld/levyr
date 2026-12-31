# Levyr: Setup Checklist

One-time setup to complete **before writing feature code** (before M0 in `Levyr-project-spec.md`). Complete it in order. Record every key in a password manager and in Vercel/Supabase env settings. Do not commit secrets to the repo.

The spec is the source of truth for the design this checklist sets up:
- Schema: spec section 2.3
- Environment variables (the full list): spec section 2.7
- Scheduler jobs (the cron SQL): spec section 2.7

---

## A. Accounts and projects
1. **GitHub repo** `gatherer` (private). Connect to Vercel. - DONE
2. **Supabase project** (free tier is fine to start). Note the project URL, project ref, anon key, service role key, and database connection string. Save the **database password** too (the CLI asks for it when you link the project). - DONE
3. **Vercel project** linked to the repo. Set production branch to `main`. Note the production URL. - DONE
4. **Google Cloud project** `gatherer`. - DONE
5. **won.dev** account: create a live API key (`WONDEV_API_KEY`), add balance, and set a daily limit.
6. **DeepSeek** account: create an API key; fund a small balance. Model ID is "deepseek-flash" (the API also accepts `deepseek-v4-pro`; the old documented "DeepSeek V4.1 Flash-1017" is rejected with 400). - DONE
7. **Tavily** account: create an API key (free tier is enough to start). - DONE

## B. Generate secrets
Create both yourself, store them in your password manager, and add them as environment variables (section E).
1. `CRON_SECRET`: a random string, e.g. `openssl rand -base64 32`. - DONE
2. `TOKEN_ENCRYPTION_KEY`: a random 32-byte key, e.g. `openssl rand -base64 32`. **Never change it after tokens are stored with it**, or the stored Gmail tokens become unreadable and both mailboxes must be reconnected. - DONE

## C. Supabase setup
1. Enable extensions: `pg_cron`, `pg_net`, `citext`, `pgcrypto`. - DONE
2. **Auth (email + password):** turn on the Email provider with password sign-in, disable public signups, and create Ben's user manually with a strong, unique password saved in your password manager. - DONE
3. **Auth URLs:** set the Site URL to the Vercel production URL and add `http://localhost:3000` to the redirect URLs. - DONE
4. **Supabase CLI:** install it, then `supabase login`, `supabase init` in the repo, and `supabase link --project-ref <ref>`. - DONE
5. **Vault:** store `CRON_SECRET` (the same value you set in Vercel) and the app base URL in Supabase Vault (e.g. `vault.create_secret(...)`) so the cron SQL can read them. - DONE
6. **Migrations:** write the schema from spec 2.3 into a migration file and run `supabase db push`. Turn on RLS and add the owner-only policy for every table. Insert the single `settings` row. - DONE

## D. Google Cloud / Gmail
1. Enable the Gmail API. - DONE
2. Configure the OAuth consent screen: user type **External**, publish status **In production** (not Testing: Testing refresh tokens expire after 7 days). Fill in the required fields: app name, user support email, developer contact email. - DONE
3. Add scopes `gmail.send`, `gmail.readonly` (+ `gmail.modify` only if labeling). - DONE
4. Create an OAuth client (Web). Authorized redirect URIs: `http://localhost:3000/api/mailboxes/callback` now, and the Vercel production callback URL after the first deploy (section E). - **DONE (2026-11-15):** the production callback was registered; the localhost URI was added after Google returned `redirect_uri_mismatch`, and local consent then succeeded.
5. Expect an "unverified app" warning screen for a personal app; acceptable for a single user. Confirm it does not block the connection. - DONE
6. Connecting both mailboxes (including the Lehigh address, known to allow OAuth) is part of M0. - **Verifying under M0:** local OAuth succeeded on 2026-11-15 after the redirect URI was registered. Confirm both addresses are `active` locally and repeat on production.

## E. Vercel environment variables and first deploy
1. Set every variable in the spec's environment variables table (section 2.7) in Vercel (production) and in `.env`. Add `.env` to `.gitignore` (create-next-app only ignores `.env*.local` by default). Commit a `.env.example` with names only, no values. - DONE
2. Deploy once to get the final production URL. - DONE
3. After the first deploy, set the URL-dependent variables: `PIXEL_BASE_URL` (the production URL, starting on `vercel.app`) and `GOOGLE_REDIRECT_URI` (production callback). Add that callback to the Google OAuth client (section D, step 4), then redeploy. - DONE
4. Add the caveman logo to the app's `public` folder when you have it. - DONE

**Later (M18, MCP connectors):** also set `MCP_ISSUER_URL` (the production origin) and `MCP_TOKEN_SIGNING_KEY` (`openssl rand -base64 32`). See `docs/reference/mcp.md`.

## F. Scheduler jobs (after the first deploy)
1. In the Supabase SQL editor, create the two cron jobs from spec section 2.7 (tick every minute, poll every 5 minutes). - DONE. `gatherer-poll` records replies/bounces automatically; `gatherer-tick` reaches `/api/cron/tick`, which now exists (M4) and returns 200/401. Verify after deploy that both point at the production URL and that `cron.job_run_details` shows 200s.
2. The spec's SQL shows `<APP_URL>` and `<CRON_SECRET>` as placeholders. Replace them with Vault lookups (or paste the values directly). Check Supabase's Vault docs for the current syntax. - DONE

## G. Local development
- Next.js app scaffolded with TypeScript and Tailwind v4 (Turbopack); `.env` mirrors the spec's environment variables table. The original claim that this included shadcn/ui was **not true at the time**; the scaffold now exists, and M2 installs shadcn/ui and TanStack Table v8. - DONE (scaffold; M2 adds shadcn/ui + TanStack Table)
- Supabase CLI for migrations; local and production schemas kept in sync through migration files only. - DONE
- Use a separate test Gmail address and 2-3 throwaway recipient addresses for M0 and M4 testing. - DONE

## H. Verify during setup (not yet confirmed)
- [ ] **Vercel Deployment Protection** does not block `/api/cron/*` on the production URL. The cron test in section I will show this. - DONE
- [ ] **Vercel plan terms:** check whether outreach for side ventures counts as commercial use, which the free plan may not allow. - DONE
- [ ] **Function time limits:** the AI routes (Finder bio and LinkedIn import; later, personalization with search plus two DeepSeek calls) may need a longer timeout than the default. - DONE
- [ ] **Gmail scope status:** confirm how Google classifies `gmail.readonly` and whether "In production" needs anything extra. - DONE

## I. Exit criteria (setup is done when all are true)

**Partially verified as of 2026-11-15.** The app is deployed and the M1 login/shell and M2 leads/companies screens passed their production checks.
- **Verified on production (2026-11-15):** the app deploys and shows the login page; Ben can log in and a non-owner is rejected; the M1 shell/nav/theme and M2 screens work; the Gmail OAuth redirect works from localhost.
- **Still pending:** the M0 production mailbox round trip and day-8 token check; a fresh audit of every Vercel environment variable. (The `gatherer-tick` scheduler is confirmed calling production every minute with 200s, and 401 without the secret.)

- [ ] App deploys to Vercel and shows the login page.
- [ ] Ben can log in with email and password; a second account cannot (signups are disabled).
- [ ] `CRON_SECRET` and `TOKEN_ENCRYPTION_KEY` are generated and saved in the password manager.
- [x] Supabase can call `/api/cron/tick` and gets a 200 (and a 401 without the secret). — verified on production 2026-11-15.
- [ ] Every environment variable in the spec is set in Vercel (production) and `.env`.
- [ ] Gmail OAuth redirect works from both localhost and production.
