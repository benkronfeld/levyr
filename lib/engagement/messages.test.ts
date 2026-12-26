import { describe, expect, it } from "vitest";

import { overrideKey } from "@/lib/sequences/overrides";
import { buildEngagementMessages } from "./messages";

const LEAD = {
  id: "lead-1",
  full_name: "Jane Doe",
  company: "Acme",
  job_title: "Founder",
};

const OPENER_STEP = {
  id: "step-0",
  position: 0,
  template_id: "t-1",
  subject_override: null,
  body_override: null,
};

const FOLLOW_UP_STEP = {
  id: "step-1",
  position: 1,
  template_id: "t-2",
  subject_override: null,
  body_override: null,
};

const OPENER_TEMPLATE = {
  id: "t-1",
  subject: "Hello {{full_name}}",
  body: "<p>First email</p>",
};

/** Subjectless: the follow-up replies in the opener's thread. */
const FOLLOW_UP_TEMPLATE = {
  id: "t-2",
  subject: null,
  body: "<p>Follow up</p>",
};

function message(
  overrides: Partial<{
    id: string;
    step_id: string;
    status: string;
    scheduled_at: string | null;
    sent_at: string | null;
    rendered_subject: string | null;
    rendered_body: string | null;
    rendered_body_text: string | null;
  }> = {},
) {
  return {
    id: "message-1",
    step_id: "step-0",
    status: "scheduled",
    scheduled_at: "2026-12-01T15:00:00.000Z",
    sent_at: null,
    rendered_subject: null,
    rendered_body: null,
    rendered_body_text: null,
    ...overrides,
  };
}

describe("buildEngagementMessages", () => {
  it("lists sent and scheduled messages in step order with labels", () => {
    const result = buildEngagementMessages({
      steps: [OPENER_STEP, FOLLOW_UP_STEP],
      templates: [OPENER_TEMPLATE, FOLLOW_UP_TEMPLATE],
      messages: [
        message({
          id: "sent-0",
          status: "sent",
          sent_at: "2026-11-30T15:00:00.000Z",
          rendered_subject: "Hello Jane Doe",
          rendered_body: "<p>Sent opener</p>",
          rendered_body_text: "Sent opener",
        }),
        message({ id: "scheduled-1", step_id: "step-1" }),
      ],
      overrides: new Map(),
      lead: LEAD,
      enrollmentActive: true,
    });

    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      id: "sent-0",
      label: "Opener",
      status: "sent",
      subject: "Hello Jane Doe",
      html: "<p>Sent opener</p>",
      text: "Sent opener",
      sentAt: "2026-11-30T15:00:00.000Z",
    });
    expect(result[1]).toMatchObject({
      id: "scheduled-1",
      label: "Follow-up 1",
      status: "scheduled",
      // A subjectless follow-up inherits the previous email's subject.
      subject: "Hello Jane Doe",
      scheduledAt: "2026-12-01T15:00:00.000Z",
    });
    expect(result[1].html).toContain("Follow up");
    expect(result[1].text).toBe("Follow up");
  });

  it("renders a scheduled opener from the template and the lead", () => {
    const [opener] = buildEngagementMessages({
      steps: [OPENER_STEP],
      templates: [OPENER_TEMPLATE],
      messages: [message()],
      overrides: new Map(),
      lead: LEAD,
      enrollmentActive: true,
    });

    expect(opener.subject).toBe("Hello Jane Doe");
    expect(opener.html).toContain(
      '<div dir="ltr"><div>First email</div></div>',
    );
    expect(opener.html).not.toContain("style=");
    expect(opener.text).toBe("First email");
  });

  it("includes the mailbox signature in a scheduled preview", () => {
    const [opener] = buildEngagementMessages({
      steps: [OPENER_STEP],
      templates: [OPENER_TEMPLATE],
      messages: [message()],
      overrides: new Map(),
      lead: LEAD,
      enrollmentActive: true,
      signatureHtml: "<p>Ben Kronfeld</p>",
    });

    expect(opener.html).toContain("Ben Kronfeld");
    expect(opener.html).toContain('data-smartmail="gmail_signature"');
    expect(opener.text).toContain("Ben Kronfeld");
  });

  it("prefers a complete sent snapshot over re-rendering", () => {
    const [opener] = buildEngagementMessages({
      steps: [OPENER_STEP],
      templates: [OPENER_TEMPLATE],
      messages: [
        message({
          status: "sent",
          sent_at: "2026-11-30T15:00:00.000Z",
          rendered_subject: "The exact subject",
          rendered_body: "<p>The exact body</p>",
          rendered_body_text: "The exact body",
        }),
      ],
      overrides: new Map(),
      lead: LEAD,
      enrollmentActive: true,
    });

    expect(opener.subject).toBe("The exact subject");
    expect(opener.html).toBe("<p>The exact body</p>");
    expect(opener.text).toBe("The exact body");
  });

  it("re-renders a sent message whose stored snapshot is blank", () => {
    const [opener] = buildEngagementMessages({
      steps: [OPENER_STEP],
      templates: [OPENER_TEMPLATE],
      messages: [
        message({
          status: "sent",
          rendered_subject: "",
          rendered_body: "",
          rendered_body_text: "",
        }),
      ],
      overrides: new Map(),
      lead: LEAD,
      enrollmentActive: true,
    });

    expect(opener.subject).toBe("Hello Jane Doe");
    expect(opener.html).toContain(
      '<div dir="ltr"><div>First email</div></div>',
    );
  });

  it("applies a recipient override over the step override", () => {
    const step = { ...OPENER_STEP, subject_override: "Step subject" };
    const overrides = new Map([
      [overrideKey(0, LEAD.id), { subject: "Recipient subject", body: null }],
    ]);

    const [opener] = buildEngagementMessages({
      steps: [step],
      templates: [OPENER_TEMPLATE],
      messages: [message()],
      overrides,
      lead: LEAD,
      enrollmentActive: true,
    });

    expect(opener.subject).toBe("Recipient subject");
  });

  it("shows not-yet-queued follow-ups as upcoming with rendered content", () => {
    const laterStep = {
      id: "step-2",
      position: 2,
      template_id: "t-2",
      subject_override: null,
      body_override: null,
    };

    const result = buildEngagementMessages({
      steps: [OPENER_STEP, FOLLOW_UP_STEP, laterStep],
      templates: [OPENER_TEMPLATE, FOLLOW_UP_TEMPLATE],
      messages: [message({ status: "scheduled" })],
      overrides: new Map(),
      lead: LEAD,
      enrollmentActive: true,
    });

    expect(result.map((entry) => entry.label)).toEqual([
      "Opener",
      "Follow-up 1",
      "Follow-up 2",
    ]);
    expect(result.map((entry) => entry.status)).toEqual([
      "scheduled",
      "upcoming",
      "upcoming",
    ]);
    // The subjectless follow-ups inherit the opener's rendered subject.
    expect(result[1].subject).toBe("Hello Jane Doe");
    expect(result[2].subject).toBe("Hello Jane Doe");
    expect(result[1].html).toContain("Follow up");
    expect(result[2].html).toContain("Follow up");
    expect(result[1].scheduledAt).toBeNull();
    expect(result[1].sentAt).toBeNull();
  });

  it("marks not-yet-queued steps cancelled when the enrollment is not active", () => {
    const result = buildEngagementMessages({
      steps: [OPENER_STEP, FOLLOW_UP_STEP],
      templates: [OPENER_TEMPLATE, FOLLOW_UP_TEMPLATE],
      messages: [message({ status: "sent" })],
      overrides: new Map(),
      lead: LEAD,
      enrollmentActive: false,
    });

    expect(result.map((entry) => entry.status)).toEqual(["sent", "cancelled"]);
  });

  it("never throws when a scheduled step cannot render", () => {
    const [entry] = buildEngagementMessages({
      steps: [
        { ...OPENER_STEP, template_id: null, subject_override: null },
      ],
      templates: [],
      messages: [message()],
      overrides: new Map(),
      lead: LEAD,
      enrollmentActive: true,
    });

    expect(entry.subject).toBe("");
    expect(entry.html).toBeNull();
    expect(entry.text).toBeNull();
  });

  it("keeps failed and cancelled statuses", () => {
    const result = buildEngagementMessages({
      steps: [OPENER_STEP, FOLLOW_UP_STEP],
      templates: [OPENER_TEMPLATE, FOLLOW_UP_TEMPLATE],
      messages: [
        message({ id: "failed-0", status: "failed" }),
        message({ id: "cancelled-1", step_id: "step-1", status: "cancelled" }),
      ],
      overrides: new Map(),
      lead: LEAD,
      enrollmentActive: true,
    });

    expect(result.map((entry) => entry.status)).toEqual([
      "failed",
      "cancelled",
    ]);
  });
});
