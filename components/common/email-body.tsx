"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBeastModeActive } from "@/components/app-shell/beast-mode";

const MIN_FRAME_HEIGHT = 80;
const MAX_FRAME_HEIGHT = 900;

const BODY_STYLES = [
  "body{margin:0;font:14px/1.6 -apple-system,BlinkMacSystemFont,'Inter',sans-serif;color:#111;word-break:break-word}",
  "img{max-width:100%;height:auto}",
  "table{max-width:100%}",
  "a{color:#229DC8}",
].join("");

/**
 * Beast Mode darkens the frame from the outside (`filter: invert(1)` on the
 * iframe, in globals.css), because the palette cannot reach inside another
 * document. Images are re-inverted here so they keep their real colors, and
 * the link color is the exact inverse of #FF5F1F, so it inverts back to it.
 */
const BEAST_BODY_STYLES = ["img{filter:invert(1)}", "a{color:#00a0e0}"].join("");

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

function buildEmailDocument(html: string, beast: boolean): string {
  return [
    '<!doctype html><html><head><meta charset="utf-8">',
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; font-src data:">',
    '<base target="_blank">',
    `<style>${BODY_STYLES}${beast ? BEAST_BODY_STYLES : ""}</style>`,
    `</head><body>${sanitizeEmailHtml(html)}</body></html>`,
  ].join("");
}

/** An email body in a sandboxed frame that grows to its content. */
function EmailFrame({ html }: { html: string }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const beast = useBeastModeActive();
  const [height, setHeight] = useState(160);
  const doc = useMemo(() => buildEmailDocument(html, beast), [html, beast]);

  const measure = useCallback(() => {
    const document = frameRef.current?.contentDocument;
    if (document === null || document === undefined) return;

    const scrollHeight = document.documentElement?.scrollHeight ?? 0;
    setHeight(
      Math.min(MAX_FRAME_HEIGHT, Math.max(MIN_FRAME_HEIGHT, scrollHeight)),
    );
  }, []);

  // Re-measure after each document commit; `onLoad` corrects the first pass
  // once the frame has actually parsed the `srcDoc` markup.
  useEffect(() => {
    measure();
  }, [doc, measure]);

  return (
    <iframe
      ref={frameRef}
      srcDoc={doc}
      sandbox="allow-same-origin allow-popups"
      title="Message body"
      onLoad={measure}
      style={{ height }}
      className={`w-full border-0 ${beast ? "beast-invert" : ""}`}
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
