import { describe, expect, it, vi } from "vitest";

import type { ConversationEntry } from "@/lib/profile/types";

import {
  demoSummary,
  fetchDemoSummaries,
  withDemoSummaries,
} from "./email-summaries";
import { seedDemoState } from "./fixtures";

describe("demoSummary", () => {
  it("has a 4 to 7 word summary for every sample email", () => {
    const { messages, threads } = seedDemoState(
      new Date("2026-12-27T15:00:00Z"),
    );
    const emails = [
      ...messages.filter((message) => message.status === "sent"),
      ...threads.flatMap((thread) =>
        thread.messages.map((m) => ({
          subject: m.subject,
          text: m.text ?? "",
        })),
      ),
    ];
    expect(emails.length).toBeGreaterThan(10);
    for (const email of emails) {
      const summary = demoSummary(email);
      const words = summary.split(" ").length;
      expect(words, email.text).toBeGreaterThanOrEqual(4);
      expect(words, email.text).toBeLessThanOrEqual(7);
      // An email without a written summary would echo its own opening.
      expect(email.text, summary).not.toContain(summary);
    }
  });

  it("uses the body's opening sentence for an email it does not know", () => {
    expect(
      demoSummary({
        subject: "Re: Hello",
        text: "Hi Jane,\n\nTuesday afternoon works well for me, see you then.",
      }),
    ).toBe("Tuesday afternoon works well for me, see");
    expect(demoSummary({ subject: "Re: Hello", text: "" })).toBe("Hello");
  });
});

describe("demo summaries of a visitor's own email", () => {
  it("asks once, then shows what came back", async () => {
    const history = [
      {
        direction: "outbound",
        subject: "Re: Hello",
        text: "Tuesday works for me, I will bring my resume.",
        summary: "",
      },
    ] as ConversationEntry[];
    const serverFetch = vi.fn<typeof fetch>(async () =>
      Response.json({ summaries: ["Confirmed Tuesday and promised resume"] }),
    );
    await fetchDemoSummaries(history, serverFetch);
    await fetchDemoSummaries(history, serverFetch);
    expect(serverFetch).toHaveBeenCalledTimes(1);
    expect(withDemoSummaries(history)[0]!.summary).toBe(
      "Confirmed Tuesday and promised resume",
    );
  });
});
