"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

const MAX_FRAME_HEIGHT = 900;

const BODY_STYLES = [
  // `flow-root` keeps the last block's margins inside the body box, so the
  // measured height matches what is actually drawn.
  "body{display:flow-root;margin:0;font:14px/1.6 -apple-system,BlinkMacSystemFont,'Inter',sans-serif;color:#111;word-break:break-word}",
  "img{max-width:100%;height:auto}",
  "table{max-width:100%}",
  "a{color:#229DC8}",
].join("");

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
      // Remote images would phone home; leave the tag but drop the src.
      .replace(/(<img\b[^>]*?\bsrc\s*=\s*)(["'])https?:\/\/[\s\S]*?\2/gi, "$1$2$2")
  );
}

function buildEmailDocument(html: string): string {
  return [
    '<!doctype html><html><head><meta charset="utf-8">',
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; font-src data:">',
    '<base target="_blank">',
    `<style>${BODY_STYLES}</style>`,
    `</head><body>${sanitizeEmailHtml(html)}</body></html>`,
  ].join("");
}

/** An email body in a sandboxed frame that grows to its content. */
function EmailFrame({ html }: { html: string }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const observerRef = useRef<ResizeObserver | null>(null);
  const [height, setHeight] = useState(0);
  const doc = useMemo(() => buildEmailDocument(html), [html]);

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
      style={{ height }}
      className="w-full border-0"
    />
  );
}

interface EmailBodyProps {
  html: string | null;
  text: string | null;
  /** Shown when the message has neither part. */
  emptyLabel?: string;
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
}: EmailBodyProps) {
  if (html !== null && html.trim().length > 0) {
    return <EmailFrame html={html} />;
  }

  if (text !== null && text.trim().length > 0) {
    return (
      <pre className="whitespace-pre-wrap font-sans text-sm leading-6 text-gray-800">
        {text}
      </pre>
    );
  }

  return <p className="text-sm text-gray-500">{emptyLabel}</p>;
}
