# MCP server: Claude and ChatGPT connectors (M18)

Built locally on 2026-12-30. The migration was applied to the linked project on 2026-12-30. Not deployed; no real Claude or ChatGPT client has connected.

**Claude only (Ben, 2026-12-31):** ChatGPT can no longer register or connect; ignore the ChatGPT details below. The chat box has no model menu or connect pop-up.

## What it is
Levyr serves one remote MCP endpoint, `/api/mcp`, protected by its own OAuth 2.1 server. Ben adds it once as a custom connector in Claude and in ChatGPT. The model runs in that client on Ben's plan; Levyr supplies the tools and keeps the rules.

## Setup
1. `supabase/migrations/20261230120000_mcp.sql` (applied 2026-12-30).
2. Set `MCP_ISSUER_URL` (the exact origin Ben browses; the consent form is checked against it) and `MCP_TOKEN_SIGNING_KEY` (32 characters or more). Without both, every MCP and OAuth endpoint answers 503.
3. Redeploy, then add `<origin>/api/mcp` as a custom connector (the **Connect** pop-up fills it in for Claude and copies it for ChatGPT) and press **Allow**.

## Endpoints
| Path | Who may call | Purpose |
|---|---|---|
| `/.well-known/oauth-protected-resource` (also `/api/mcp` suffix), `/.well-known/oauth-authorization-server` | Anyone | Discovery |
| `/api/oauth/register` | Anyone, rate-limited | Dynamic client registration |
| `/api/oauth/authorize` | Anyone; stores a request | Redirects to `/oauth/consent?request=<id>` |
| `/oauth/consent`, `POST /api/oauth/consent` | Owner session only | Allow or Deny |
| `/api/oauth/token`, `/api/oauth/revoke` | Public client with a code or token | Issue, rotate, revoke |
| `/api/mcp` | Bearer token | MCP over Streamable HTTP |
| `/api/connections`, `/api/agent-activity` | Owner session | Settings and Dashboard |

Code: `lib/mcp/` (OAuth in `oauth.ts`, endpoint in `server.ts` and `tools.ts`, lock in `reply-lock.ts`), `lib/supabase/mcp.ts`. `lib/mcp/flow.test.ts` runs a client from registration to disconnect.

## Tools
Exactly `chatTools()` and `chatActions()` from `lib/chat/`, with the same descriptions and schemas. A test fails if the sets differ or a send, reply, launch, resume, delete, lead-finding, add-lead or add-company tool appears. The consent page's "It can / It cannot" list is written by hand: change it with the tool set.

- **Safety filter:** `isBlockedQuestion` runs over every string argument; `SAFETY_RULES` is in the server instructions.
- **Reply lock:** after a connection reads a reply, or web text from `research_contact` (2027-01-01), that provider can change nothing for 15 minutes (`REPLY_LOCK_MS`). Over MCP there is no message boundary, so this replaces the chatbox's per-message rule (Ben, 2026-12-30). It is per provider, so reconnecting does not clear it, and it fails closed: if the lock cannot be saved, the replies are withheld.
- **Rate limit:** 60 tool calls a minute per provider.
- **Logging:** `agent_activity` (client, tool, outcome, a short line for changes; never arguments or results) and `api_usage` (`claude_mcp` or `chatgpt_mcp`, tool, cost 0). `research_contact` spends Tavily credits under the feature `mcp`.

## Security review (spec §2.5)
| Item | How |
|---|---|
| Consent only for the owner | `requireOwner()` on the page, `apiOwnerGate()` plus an Origin check on the decision |
| Tokens | Random, stored only as HMAC-SHA256. Access 1 hour; refresh 90 days, rotating; a reused one revokes the grant. Codes single-use, 60 s, PKCE S256 |
| Audience and scope | Every token is bound to `<issuer>/api/mcp` and the one scope `levyr:tools` |
| Redirect addresses | Exact list: the claude.ai and claude.com callbacks and the two chatgpt.com forms. No loopback, so Claude Code uses the connector through the claude.ai account |
| Reach | A token opens `/api/mcp` only. The endpoint reads no cookie |
| Revocation | **Disconnect** deletes pending codes and revokes every grant; the next call gets 401 |
| Database | RLS on; the token tables grant `authenticated` nothing |
| Demo | The proxy refuses all of it, and the demo build fails if the MCP variables are set |

Known limits: registration is open to anyone, so a flood can use up the hourly allowance (10) and delay adding a connector; only one rotation back is checked for refresh reuse.

## Model picker
The Dashboard offers Claude Sonnet 5.5 (default) and ChatGPT 6.2 Sol; there is no in-app chat model (Ben, 2026-12-30). The picker opens inside the chat box, listing each model with **Connected** or **Connect** on each row; the chatbox has no separate Connect button. **Connect** opens a pop-up that opens Claude's add-connector link prefilled, or copies the address and opens `chatgpt.com/plugins` (unverified), and closes when the connection appears. Nothing says a model is "not set up": typing with an unconnected Claude or ChatGPT gets an automatic chat message advising to connect, and a failed connection says "AI connection failed." The demo has no menu and offers only DeepSeek V4.1 Flash, which answers in the chat. For a connected model the browser copies the request and opens `claude.ai/new?q=` or `chatgpt.com/?q=`; the prefill is best effort and untested. The hand-off is built in the browser, not by `POST /api/chat`, so the tab is not popup-blocked.

## Still open in M18
- Nothing about background work: bios, extraction, Autofill and summaries stay on DeepSeek through `lib/ai/engine.ts` (Ben, 2026-12-30).
- Applying the migration, deploying, and a real task through each connector.
- Whether Ben's ChatGPT plan allows connectors that make changes, and the exact model name.
