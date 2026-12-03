# Writing check

> **Purpose:** How the M8 writing check copy-edits an email draft, and what guarantees keep a model rewrite from changing anything but the words.
>
> **Scope:** The two authoring surfaces — the Templates editor and the sequence wizard's Email content stage — the `POST /api/writing/check` route, the DeepSeek call, the preservation guard, and Apply semantics. It deliberately does not cover the wizard's Preview stage or the Inbox reply composer.

## Where it appears

- `components/templates/template-editor.tsx` (template create and edit).
- `components/sequences/wizard/content-stage.tsx` (each step, in Template and Custom modes).

Both render `components/writing/writing-check.tsx` above the shared `TemplateComposer`. The composer itself is untouched, so `components/sequences/wizard/preview-stage.tsx` and `components/inbox/reply-composer.tsx` never show the feature.

## Flow

1. The tone picker defaults to **Formal**; **Friendly** and **Concise** are the alternatives.
2. **Check writing** posts `{ subject, body, tone }` to `/api/writing/check` (owner-gated, `no-store`, `maxDuration` 60).
3. `lib/writing/service.ts` returns `not_configured` before any paid call when `DEEPSEEK_API_KEY` or `DEEPSEEK_MODEL` is missing. Otherwise it makes exactly one `generateJson` call (temperature 0.3, `maxRetries: 0`) with the tone-specific instructions and a data-only prompt.
4. `lib/writing/guard.ts` checks the model answer. Any issue rejects the rewrite as a whole with a 422 and a content-free issue list.
5. A valid rewrite opens a review dialog: the suggested subject, the body in the shared sandboxed `EmailBody` frame, and **Apply** / **Cancel** / **Check again**. Nothing changes until Apply.
6. Apply writes only fields whose text changed. In the wizard, `lib/sequences/writing-apply.ts` turns a changed field into `subject_override` / `body_override`; an unchanged field stays inherited, and a rewrite equal to the template collapses back to `null`. A blank follow-up subject stays blank, so it still replies in the existing thread.

## What the guard enforces

The model may change only human-readable words. A rewrite is rejected for:

- a different HTML tag sequence (names, order, count; void tags normalize);
- any changed `href` on `<a>` or `src` on `<img>` (entity differences such as `&amp;` are tolerated);
- any added, removed, changed, or reordered `{{attribute|fallback}}` token, compared per field with the renderer's linear scanner (`scanTemplateTokens` in `lib/templates/render.ts`); a token moved out of the visible text (into a comment or an attribute) counts as removed, because it no longer personalizes the message;
- unsafe markup: `script`, `style`, `iframe`, `object`, `embed`, `form`, `meta`, `link`, `base`, `svg`, `on*` / `style` / `srcset` / `srcdoc` attributes, duplicate attribute names (a browser keeps the first value), and `javascript:` / `vbscript:` / `data:text/html` URLs;
- a subject invented where the draft had none, or dropped where it had one;
- a new URL, a new multi-digit number, or a new email address in the visible text;
- visible length outside 50–200% of the original when the original is at least 80 characters;
- over-limit output (subject 200 characters, body 20,000) or an empty body.

Normalization is limited to stripping a model-supplied code fence, collapsing subject newlines, decoding basic entities in the subject, and trimming. The guard never repairs structure; the user runs the check again, which is a new explicit call.

## Failure handling

| Outcome | HTTP | UI |
|---|---|---|
| valid rewrite | 200 `{ subject, body }` | review dialog |
| guard rejection | 422 `writing_invalid_result` + `issues` | issue list, Try again |
| missing key | 503 `writing_unavailable` | inline error |
| provider failure | 502 `writing_failed` | inline error |
| bad request | 400 `invalid_request` + field errors | inline error |

Logs contain only the failure reason/provider kind and the issue codes — never the subject, body, or prompt. One click is one call; there is no automatic retry.

## Tests

`lib/writing/{guard,prompts,schema,service}.test.ts` and `lib/sequences/writing-apply.test.ts`, plus `scanTemplateTokens` cases in `lib/templates/render.test.ts`. The guard tests cover tag, link, image, and token changes, unsafe markup, invented subjects, new facts, length shift, entity noise, and fenced output; the service tests mock `@/lib/ai/deepseek`.
