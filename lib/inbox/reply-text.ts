/**
 * Plain-text alternative for an Inbox reply.
 *
 * The conversion is shared with every other outgoing email body; this module
 * keeps the Inbox's name for it. Client-safe: no server-only imports.
 */

export { emailHtmlToText as replyHtmlToText } from "@/lib/email/text";
