import { describe, expect, it } from "vitest";

import { isUnsubscribeText } from "./optout-text";

describe("isUnsubscribeText", () => {
  it.each([
    "unsubscribe",
    "Please unsubscribe me",
    "opt-out",
    "opt out",
    "remove me",
    "do not email",
    "take me off",
    "stop",
    "STOP",
    "stop, thanks",
    "stop please",
    "stop, thanks, Ben",
    "stop please — Ben",
    "Thanks, but please stop.",
    "Sounds good.\n\nstop",
    "stop\n\nBen",
    "Don't email me again.",
    "Don’t email me again.",
    "Do not send me any more emails.",
    "Never email me again.",
    "Please don't contact me.",
    "opt me out",
    "I heard from: a colleague, please unsubscribe me",
    "please stop emailing me",
    "stop sending these.",
    "No more emails please.",
    "No more email, thanks.",
    "I don't want any more emails.",
    "I don’t want any more messages.",
    "Stop all emails.",
    "Stop emails.",
    "Please stop. I'm not interested.",
    "Please stop. I’m not interested.",
    "Okay, stop. That's enough.",
    "I want to stop.",
  ])("matches the opt-out text %s", (text) => {
    expect(isUnsubscribeText(text)).toBe(true);
  });

  it("matches opt-out keywords case-insensitively", () => {
    expect(isUnsubscribeText("UNSUBSCRIBE")).toBe(true);
    expect(isUnsubscribeText("Please Remove Me")).toBe(true);
  });

  it.each([
    // The exact live Gmail snippet from a "stop" reply: the client appends
    // the quoted original on the same line.
    "stop On Thu, Nov 19, 2026 at 3:33 AM <ben.e.kronfeld@gmail.com> wrote: Rep",
    "stop On Thursday, November 19, 2026 at 3:33 AM <ben.e.kronfeld@gmail.com> wrote: Rep",
    "stop On 19 Nov 2026 at 3:33 AM <ben.e.kronfeld@gmail.com> wrote: Rep",
    // A Gmail snippet truncated before the attribution's "wrote:" still splits
    // on the date, so the bare "stop" is not lost.
    "stop On Thu, Nov 19, 2026 at 3:33 AM <ben.e.kronfeld@gmail.com>",
    "Please stop\n\nOn Mon, Nov 17, 2026 at 9:00 AM <alice@example.com> wrote:\n> hello",
    "stop\n-----Original Message-----\nHello",
    "stop\nFrom: Alice <alice@example.com>\nSent: Monday",
    // Bottom-posted reply: the quote starts the snippet and the answer follows.
    "On Thu, Nov 19, 2026 at 3:33 AM <x@y.com> wrote:\n> old\n\nstop",
    "On Thu, Nov 19, 2026 at 3:33 AM <x@y.com> wrote:\n> old\n\nplease unsubscribe me",
    // Bottom-posted opt-outs after a quoted original: the split must keep
    // these forms, not only the ones in TAIL_OPTOUT / TAIL_LINE_OPTOUT.
    "On Thu, Nov 19, 2026 at 3:33 AM <x@y.com> wrote:\n> old\n\nstop emailing me",
    "On Thu, Nov 19, 2026 at 3:33 AM <x@y.com> wrote:\n> old\n\nstop sending these.",
    "On Thu, Nov 19, 2026 at 3:33 AM <x@y.com> wrote:\n> old\n\nNo more emails please.",
    "On Thu, Nov 19, 2026 at 3:33 AM <x@y.com> wrote:\n> old\n\nI don't want any more emails.",
    "On Thu, Nov 19, 2026 at 3:33 AM <x@y.com> wrote:\n> old\n\nPlease stop.",
    "On Thu, Nov 19, 2026 at 3:33 AM <x@y.com> wrote:\n> old\n\nI want to stop.",
  ])("matches a bare stop followed by a quoted reply %s", (text) => {
    expect(isUnsubscribeText(text)).toBe(true);
  });

  it.each([
    "stop by the office",
    "I will stop by the office tomorrow",
    "I had to stop using the other vendor",
    "let's stop here, but stay in touch",
    "nonstop",
    "unstoppable",
    "I stopped by yesterday",
    "stop by the office on Monday",
    "I will stop by the office on Nov 19, 2026",
    "Let's stop here; she wrote: see you soon",
    "Sounds good. On Thu, Nov 19, 2026 at 3:33 AM <x@y.com> wrote: Click unsubscribe",
    "Thanks. On Thursday, November 19, 2026 at 3:33 AM <x@y.com> wrote: stop emailing",
    "Great, talk soon.\n\nOn 19 Nov 2026 at 03:33 <x@y.com> wrote:\n> remove me",
    "On Thu, Nov 19, 2026 at 3:33 AM <x@y.com> wrote: Click unsubscribe",
    // A quoted sequence footer must not suppress when the reply above it is benign.
    "Thanks, that helps.\n\nOn Thu, Nov 19, 2026 at 3:33 AM <x@y.com> wrote:\n> Don't want these emails? Unsubscribe.",
    "I heard from: a colleague about the meeting",
    // Third-party or ordinary-prose uses of the same words are not opt-outs.
    "Do not contact my colleague; reach me directly.",
    "I never email on weekends, but happy to talk Monday.",
    "We should stop.",
    "Let's stop.",
    "There are no more emails in the queue.",
    "stop emails from going to spam",
    "No, stop by the office.",
    "Weekly newsletter",
    "",
    "   ",
  ])("does not match the benign text %s", (text) => {
    expect(isUnsubscribeText(text)).toBe(false);
  });
});
