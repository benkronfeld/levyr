"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { attachmentPublicUrl } from "@/lib/uploads/schema";

const MAX_FRAME_HEIGHT = 900;
/** The card surface an email frame blends into by default (`--card`). */
const DEFAULT_BACKGROUND = "#1a1a1a";
/** Where composer uploads live; the only remote images a frame loads. */
const UPLOADS_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? attachmentPublicUrl(process.env.NEXT_PUBLIC_SUPABASE_URL, "")
  : null;

/**
 * The frame renders every email inside the app's dark surface. Authored colors
 * and light backgrounds are overridden so a message written for a white page
 * stays readable; the sent email itself keeps its own light document styling
 * (`lib/email/html.ts`), and images are left untouched.
 */
function bodyStyles(background: string): string {
  return [
    // `flow-root` keeps the last block's margins inside the body box, so the
    // measured height matches what is actually drawn.
    `html,body{background:${background};color:#e7e7e7;color-scheme:dark}`,
    // Gmail's reading view: 14px Arial, normal line height, no added spacing.
    "body{display:flow-root;margin:0;font:14px/1.5 Arial,Helvetica,sans-serif;word-break:break-word}",
    // No blank space above the first block or below the last one.
    "body>:first-child{margin-top:0}body>:last-child{margin-bottom:0}",
    "body *{color:#e7e7e7 !important;background-color:transparent !important;border-color:#3a3a3a !important}",
    "b,strong{font-weight:700}",
    "img{max-width:100%;height:auto}",
    "table{max-width:100%}",
    // Gmail's link blue in its dark theme.
    "a,a *{color:#8ab4f8 !important;text-decoration:underline}",
    // Previews hold the authored markup; these are the styles it is sent with.
    "li:not([style]){margin-left:15px}",
    "blockquote:not([style]){margin:0 0 0 .8ex;border-left:1px solid;padding-left:1ex}",
  ].join("");
}

/**
 * Removes the obvious active content from an email body before it is written
 * into the frame. The frame's CSP (`default-src 'none'`, no scripts) is the
 * real security boundary; this stripping is defence in depth and kept
 * deliberately simple rather than a full HTML sanitizer.
 */
function sanitizeEmailHtml(html: string): string {
  return (
    html
      // Whole script/style blocks, including their contents.
      .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, "")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, "")
      // Inline event handlers in double quotes, single quotes, or unquoted.
      .replace(/\son\w+\s*=\s*"[^"]*"/gi, "")
      .replace(/\son\w+\s*=\s*'[^']*'/gi, "")
      .replace(/\son\w+\s*=\s*[^\s>]+/gi, "")
      // javascript: URLs, however they are cased or spaced.
      .replace(/javascript\s*:/gi, "")
      // Remote images would phone home; leave the tag but drop the src. Our own
      // uploads show, as they do in Gmail.
      .replace(
        /(<img\b[^>]*?\bsrc\s*=\s*)(["'])(https?:\/\/[\s\S]*?)\2/gi,
        (match, start: string, quote: string, url: string) =>
          UPLOADS_URL !== null && url.startsWith(UPLOADS_URL)
            ? match
            : `${start}${quote}${quote}`,
      )
  );
}

function buildEmailDocument(html: string, background: string): string {
  return [
    '<!doctype html><html><head><meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:${UPLOADS_URL === null ? "" : ` ${UPLOADS_URL}`}; font-src data:">`,
    '<base target="_blank">',
    `<style>${bodyStyles(background)}</style>`,
    `</head><body>${sanitizeEmailHtml(html)}</body></html>`,
  ].join("");
}

/** An email body in a sandboxed frame that grows to its content. */
function EmailFrame({ html, background }: { html: string; background: string }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const observerRef = useRef<ResizeObserver | null>(null);
  const [height, setHeight] = useState(0);
  const doc = useMemo(
    () => buildEmailDocument(html, background),
    [html, background],
  );

  const measure = useCallback(() => {
    const document = frameRef.current?.contentDocument;
    if (document === null || document === undefined) return;

    // Measure the body, not the document: the document is always at least the
    // frame's own viewport height, which would leave short messages with a
    // large blank tail inside the frame.
    const body = document.body;
    const contentHeight =
      body?.getBoundingClientRect().height ?? document.documentElement.scrollHeight;
    const next = Math.min(MAX_FRAME_HEIGHT, Math.ceil(contentHeight));
    // Ignore sub-pixel jitter so a height write can never feed back into the
    // observer as another change.
    setHeight((current) => (Math.abs(current - next) < 1 ? current : next));
  }, []);

  // The `srcDoc` document is only there once the frame has loaded, so the
  // observer is attached from `onLoad`. It keeps the frame sized through later
  // reflow: fonts loading, images decoding, or a width change from a scrollbar.
  const handleLoad = useCallback(() => {
    measure();

    observerRef.current?.disconnect();
    const body = frameRef.current?.contentDocument?.body;
    if (body === null || body === undefined || typeof ResizeObserver === "undefined") {
      return;
    }

    observerRef.current = new ResizeObserver(measure);
    observerRef.current.observe(body);
  }, [measure]);

  useEffect(() => () => observerRef.current?.disconnect(), []);

  return (
    <iframe
      ref={frameRef}
      srcDoc={doc}
      sandbox="allow-same-origin allow-popups"
      title="Message body"
      onLoad={handleLoad}
      style={{ height, background }}
      className="w-full border-0"
    />
  );
}

interface EmailBodyProps {
  html: string | null;
  text: string | null;
  /** Shown when the message has neither part. */
  emptyLabel?: string;
  /** Card color behind the HTML frame; defaults to the card surface. */
  background?: string;
}

/**
 * Renders one email body: HTML in a sandboxed frame, else plain text, else a
 * muted note. Shared by the Inbox thread and the sequence steps preview so the
 * sandbox rules live in exactly one place.
 */
export function EmailBody({
  html,
  text,
  emptyLabel = "This message has no readable body.",
  background = DEFAULT_BACKGROUND,
}: EmailBodyProps) {
  if (html !== null && html.trim().length > 0) {
    return <EmailFrame html={html} background={background} />;
  }

  if (text !== null && text.trim().length > 0) {
    return (
      <pre className="whitespace-pre-wrap font-sans text-sm leading-normal text-foreground/90">
        {text}
      </pre>
    );
  }

  return <p className="text-sm text-muted-foreground">{emptyLabel}</p>;
}
