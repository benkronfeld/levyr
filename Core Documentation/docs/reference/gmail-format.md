# Gmail-shaped outgoing mail

Every email Levyr sends should read, in "Show original", like one written in Gmail web. Code: `lib/email/{gmail,html,encoding,sender}.ts`, `lib/gmail/mime.ts`. Expected messages: `lib/email/gmail-fixtures.test.ts`.

## Rules and what they rest on

"Sourced" means a public source shows Gmail doing it. "Inferred" means it is from general knowledge of Gmail and has not been confirmed against a real message.

| Rule | Basis |
|---|---|
| `<div dir="ltr">` around the body, no font styling | Sourced (Buttondown, mailing-list archives) |
| One `<div>` per line, `<div><br></div>` for a blank line | Sourced (mailing-list archives, workspace-mcp builder) |
| `gmail_signature` class and `data-smartmail` | Sourced (archives, workspace-mcp issues) |
| No `-- ` line above the signature, signature above the quote | A Gmail setting; the default shows `-- `. Chosen so no unwritten text is added |
| `gmail_quote gmail_quote_container`, `gmail_attr`, blockquote style | Sourced (six real replies, workspace-mcp golden skeleton) |
| `On Tue, Dec 22, 2026 at 3:04 PM Name <email> wrote:` with a narrow no-break space | Inferred (US English) |
| `> ` quoting, `>` for blank lines | Sourced (golden skeleton) |
| Plain text: `*bold*` and italics, `label <url>` | Sourced (Buttondown) |
| Plain text lists (`   - `, `   1. `) and `[image: name]` | Inferred |
| Plain text hard-wrapped at 76 | Sourced loosely (gogcli #1058 saw maximums of 70 and 76) |
| `charset="UTF-8"`, no encoding header for short ASCII, quoted-printable otherwise | Sourced (gogcli #1058, golden skeleton); the 76-column switch point is inferred |
| Boundary `000000000000` plus 16 hex; order `MIME-Version, References, In-Reply-To, From, Date, Message-ID, Subject, To` | Sourced (golden skeleton) |
| `Date` with a numeric offset in the owner's time zone | Sourced (Buttondown) |
| `<li style="margin-left:15px">`, link without `target` | Inferred; sourced (Buttondown) |

Sources: <https://buttondown.com/blog/plain-text-email>, <https://github.com/taylorwilsdon/google_workspace_mcp/pull/1237> (`tests/gmail/fixtures`, `gmail/gmail_web_mime.py`), <https://github.com/openclaw/gogcli/issues/1058>, <https://github.com/openclaw/gogcli/pull/1250>, <https://mail.python.org/pipermail/inpycon/attachments/20160620/a8ccadeb/attachment.html>, <https://mail.haskell.org/pipermail/haskell-cafe/attachments/20160619/85c23723/attachment.html>.

## Authoring shapes

The composer writes `<div>` lines. Templates saved earlier use `<p>`, which was sent with a blank line between paragraphs, so conversion writes that line. Opening one in the composer shows the converted lines.

Body styling and classes are dropped. A signature keeps its own inline styles.

## Differences that remain

- Gmail's API adds its own `Received ... with HTTPREST` hop.
- `Message-ID` is `<uuid@sender-domain>`, not `@mail.gmail.com`; reconciliation depends on choosing it.
- The open-tracking image is a remote `display:none` pixel.
- Images are remote URLs; Gmail embeds inserted images as `cid:` attachments.
- Uploaded files are links, not attachments.
- A follow-up after a reconciled send reads the quoted message from Gmail; if that fails, it goes without a quote. The same applies to an Inbox reply.

## Checking against the real thing

Send one message from Gmail web and the same text from Levyr to an address you control, open "Show original" on both, and compare.
