# CLAUDE.md

**The full project instructions live in [`Core Documentation/CLAUDE.md`](Core%20Documentation/CLAUDE.md). Read that file in full before changing code.** This root file exists only so Claude Code sessions pick up the pointer automatically; the content there is authoritative.

Core documentation is organized under `Core Documentation/`:

| Document | Purpose |
|---|---|
| [CLAUDE.md](Core%20Documentation/CLAUDE.md) | Standing instructions for Claude Code sessions |
| [Levyr-project-spec.md](Core%20Documentation/Levyr-project-spec.md) | Product, schema, API, and scheduling source of truth |
| [Levyr-setup-checklist.md](Core%20Documentation/Levyr-setup-checklist.md) | One-time infrastructure setup |
| [architecture.md](Core%20Documentation/architecture.md) | System design and how components interact |
| [changelog.md](Core%20Documentation/changelog.md) | Timeline of notable changes |
| [project_status.md](Core%20Documentation/project_status.md) | Milestones, progress, last stopping point |
| [reference_docs.md](Core%20Documentation/reference_docs.md) | Index of feature deep dives in `Core Documentation/docs/reference/` |

[README.md](README.md) is the repo overview.

Non-negotiables, also stated in the full file:

- Single user, private app. No signup, teams, billing, or multi-tenancy.
- Never double-send; never email someone who replied or bounced.
- A sequence is one intro plus at most three follow-ups. There is no unsubscribe or suppression feature.
- Opens are a soft signal; replies are the real metric.
- Nothing enters Leads without an explicit click.
- The finder provider stays swappable.
- RLS on every table; `authenticated` is SELECT-only. All writes use the service-role key server-side.
- Gmail refresh tokens are AES-256-GCM encrypted with `TOKEN_ENCRYPTION_KEY`; never rotate that key after tokens exist.
- A milestone is done only when verified on the deployed Vercel app.
- **Claude never runs `git commit`, `git push`, `git merge`, `git rebase`, `git reset`, branch/tag changes, or any other history- or remote-changing git command unless Ben explicitly runs `/git-branch` or `/git-main` himself.** This is a standing instruction, not mechanically enforced; never work around it. See the full file for details.
