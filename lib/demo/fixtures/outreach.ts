/**
 * One finished, one active and one draft sequence, built from whatever leads,
 * templates and mailboxes the other fixtures provide. Ids are deterministic so
 * links survive a reset.
 */

import { formatEmailHtml } from "@/lib/email/html";
import { renderEmail } from "@/lib/engine/render";
import { nextValidSendTime, startOfZonedDay } from "@/lib/engine/time-window";
import { inheritedSubjectForStep } from "@/lib/sequences/preview-base";
import type { SequenceRow, SequenceStepRow } from "@/lib/sequences/types";

import type {
  DemoLead,
  NetworkData,
  OutreachData,
  SettingsData,
} from "../types";

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
/** Contacts in the finished and the active sequence, at most. */
const RUN_SIZE = 8;
const DRAFT_SIZE = 4;

const REPLIES = [
  "Thanks for the note, and nice project. I have 20 minutes later this week if you do.",
  "Happy to chat. Could you send your resume and a couple of times that work?",
  "Thanks for writing. What kind of work are you hoping to do this summer?",
  "We do not have an opening on my team, but I can point you to someone who is hiring.",
];

const OPENER = {
  subject: "Student looking for a startup role, {{first_name|there}}",
  body:
    "<p>Hi {{first_name|there}},</p><p>I am a sophomore studying computer " +
    "science and looking for a summer internship and would love to hear about " +
    "{{company|your team}}. Do you have fifteen minutes in the next couple " +
    "of weeks?</p><p>Thanks</p>",
};

const FOLLOW_UP =
  "<p>Hi {{first_name|there}},</p><p>Just floating this back to the top in " +
  "case it got buried. No pressure either way.</p>";

/** A UUID that is the same on every seed. */
function demoId(kind: number, index: number): string {
  return `d0000000-000${kind.toString(16)}-4000-8000-${index
    .toString(16)
    .padStart(12, "0")}`;
}

interface Plan {
  index: number;
  name: string;
  /** Days between a step and the one before it. */
  gaps: number[];
  leads: DemoLead[];
  /** Days ago the nth contact was sent the opener. */
  startedDaysAgo: (position: number) => number;
  /** The step the nth contact replies to, or null. */
  repliesAt: (position: number) => number | null;
}

const ASSISTANT = "Anna Reyes <anna.reyes@example.com>";

/**
 * On the newest reply the contact copies in their assistant, who answers, so
 * the demo Inbox shows Reply, Reply all, and replying to one person.
 */
function addAssistant(data: OutreachData, messageId: string): void {
  const threadId = data.messages.find((row) => row.id === messageId)?.thread_id;
  const thread = data.threads.find((row) => row.threadId === threadId);
  const reply = thread?.messages.findLast((message) => !message.isOwn);
  if (thread === undefined || reply === undefined) return;

  reply.cc = ASSISTANT;
  reply.text = `${reply.text}\n\nI've copied in Anna, my assistant, who can find a time.`;
  thread.messages.push({
    id: demoId(6, 999_999),
    from: ASSISTANT,
    fromEmail: "anna.reyes@example.com",
    to: thread.mailboxAddress,
    cc: reply.from,
    subject: reply.subject,
    // Seconds later: a fixture reply can be as little as a minute old.
    date: new Date(Date.parse(reply.date) + 30_000).toISOString(),
    text: "Hi, happy to set this up. Would Tuesday at 2pm or Thursday at 10am work for you?",
    html: null,
    isOwn: false,
  });
}

export function outreachFixtures(
  now: Date,
  network: NetworkData,
  settings: Pick<SettingsData, "mailboxes" | "settings">,
): OutreachData {
  const data: OutreachData = {
    sequences: [],
    steps: [],
    overrides: [],
    enrollments: [],
    messages: [],
    events: [],
    threads: [],
    threadReads: {},
    threadHidden: {},
  };

  const timezone = settings.settings.timezone;
  const window = {
    timezone,
    windowDays: settings.settings.default_window_days,
    windowStart: settings.settings.default_window_start,
    windowEnd: settings.settings.default_window_end,
  };
  const contactable = network.leads.filter((lead) => lead.email !== null);
  const activeMailboxes = settings.mailboxes.filter(
    (mailbox) => mailbox.status === "active",
  );
  const openerTemplate = network.templates.find(
    (template) => (template.subject ?? "").trim() !== "",
  );
  const followUpTemplate = network.templates.find(
    (template) => (template.subject ?? "").trim() === "",
  );

  /**
   * `days` before today, mid-morning, spread a few minutes per contact. Today's
   * are just before now, so the Dashboard has activity at any hour.
   */
  const at = (days: number, position: number): Date => {
    if (days === 0) {
      return new Date(now.getTime() - (position + 1) * 7 * 60_000);
    }
    return new Date(
      startOfZonedDay(
        new Date(now.getTime() - days * DAY_MS),
        timezone,
      ).getTime() +
        10 * HOUR_MS +
        position * 7 * 60_000,
    );
  };

  function sequenceRow(
    index: number,
    name: string,
    status: SequenceRow["status"],
    leads: readonly DemoLead[],
    createdDaysAgo: number,
  ): SequenceRow {
    const createdAt = at(createdDaysAgo, 0).toISOString();
    return {
      id: demoId(1, index),
      name,
      status,
      mailbox_id:
        activeMailboxes[index % Math.max(1, activeMailboxes.length)]?.id ??
        null,
      window_days: [...window.windowDays],
      window_start: window.windowStart,
      window_end: window.windowEnd,
      timezone,
      audience_list_ids: [
        ...new Set(leads.flatMap((lead) => lead.list_ids.slice(0, 1))),
      ],
      audience_lead_ids: leads.map((lead) => lead.id),
      launched_at: status === "draft" ? null : createdAt,
      paused_at: null,
      created_at: createdAt,
    };
  }

  function addSteps(index: number, gaps: number[]): SequenceStepRow[] {
    const steps = gaps.map((gap, position): SequenceStepRow => {
      const template = position === 0 ? openerTemplate : followUpTemplate;
      return {
        id: demoId(2, index * 100 + position),
        sequence_id: demoId(1, index),
        position,
        template_id: template?.id ?? null,
        subject_override:
          template === undefined && position === 0 ? OPENER.subject : null,
        body_override:
          template !== undefined
            ? null
            : position === 0
              ? OPENER.body
              : FOLLOW_UP,
        days_after_previous: gap,
      };
    });
    data.steps.push(...steps);
    return steps;
  }

  function run(plan: Plan): void {
    const sequence = sequenceRow(
      plan.index,
      plan.name,
      "active",
      plan.leads,
      plan.startedDaysAgo(0),
    );
    const steps = addSteps(plan.index, plan.gaps);
    const mailbox = activeMailboxes.find((m) => m.id === sequence.mailbox_id)!;
    let stillActive = false;

    plan.leads.forEach((lead, position) => {
      const key = plan.index * 1000 + position;
      const enrollment: OutreachData["enrollments"][number] = {
        id: demoId(3, key),
        sequence_id: sequence.id,
        lead_id: lead.id,
        status: "completed",
      };
      data.enrollments.push(enrollment);

      const threadId = `demo-thread-${key}`;
      const thread: OutreachData["threads"][number] = {
        threadId,
        subject: "",
        mailboxAddress: mailbox.address,
        recipient: { name: lead.full_name, email: lead.email! },
        messages: [],
      };
      const repliesAt = plan.repliesAt(position);
      let daysAgo = plan.startedDaysAgo(position);
      let previousSubject: string | null = null;

      for (const step of steps) {
        if (step.position > 0) daysAgo -= step.days_after_previous;
        const messageId = demoId(4, key * 100 + step.position);
        const base = {
          id: messageId,
          enrollment_id: enrollment.id,
          sequence_id: sequence.id,
          step_position: step.position,
          mailbox_id: mailbox.id,
          to_email: lead.email!,
          error: null,
        };
        const sentAt = at(daysAgo, position);

        if (sentAt.getTime() >= now.getTime() || daysAgo < 0) {
          const due = nextValidSendTime(
            new Date(
              Math.max(sentAt.getTime(), now.getTime() + HOUR_MS),
            ),
            window,
            now,
          );
          data.messages.push({
            ...base,
            status: "scheduled",
            scheduled_at: due.toISOString(),
            sent_at: null,
            subject: "",
            html: "",
            text: "",
            thread_id: null,
          });
          enrollment.status = "active";
          stillActive = true;
          break;
        }

        const template = network.templates.find(
          (row) => row.id === step.template_id,
        );
        const rendered = renderEmail({
          subject: inheritedSubjectForStep({
            templateSubject: template?.subject ?? null,
            stepSubjectOverride: step.subject_override,
            previousSubject,
          }),
          bodyHtml: template?.body ?? null,
          lead,
          subjectOverride: step.subject_override,
          bodyOverride: step.body_override,
          signatureHtml: mailbox.signature,
        });
        previousSubject = rendered.subject;
        thread.subject ||= rendered.subject;
        const html = formatEmailHtml(rendered.html);
        data.messages.push({
          ...base,
          status: "sent",
          scheduled_at: sentAt.toISOString(),
          sent_at: sentAt.toISOString(),
          subject: rendered.subject,
          html,
          text: rendered.text,
          thread_id: threadId,
        });
        thread.messages.push({
          id: messageId,
          from: mailbox.address,
          fromEmail: mailbox.address,
          to: lead.email!,
          subject: rendered.subject,
          date: sentAt.toISOString(),
          text: rendered.text,
          html,
          isOwn: true,
        });

        const event = (
          type: "open" | "reply",
          time: number,
          snippet: string | null,
        ) => {
          const occurred = new Date(Math.min(time, now.getTime() - 60_000));
          data.events.push({
            id: demoId(5, data.events.length),
            enrollment_id: enrollment.id,
            message_id: messageId,
            type,
            occurred_at: occurred.toISOString(),
            snippet,
            probable_proxy: false,
          });
          return occurred;
        };

        const replied = repliesAt === step.position;
        if (replied || (position + step.position) % 3 !== 0) {
          event("open", sentAt.getTime() + 2 * HOUR_MS, null);
        }
        if (replied) {
          const text = REPLIES[(plan.index + position) % REPLIES.length];
          const occurred = event("reply", sentAt.getTime() + 5 * HOUR_MS, text);
          thread.messages.push({
            id: demoId(6, key),
            from: `${lead.full_name} <${lead.email}>`,
            fromEmail: lead.email,
            to: mailbox.address,
            subject: `Re: ${thread.subject}`,
            date: occurred.toISOString(),
            text,
            html: null,
            isOwn: false,
          });
          enrollment.status = "replied";
          break;
        }
      }

      if (thread.messages.length > 0) data.threads.push(thread);
    });

    sequence.status = stillActive ? "active" : "completed";
    data.sequences.push(sequence);
  }

  const finished = contactable.slice(0, RUN_SIZE);
  const rest = contactable.slice(finished.length);
  const active = rest.slice(0, RUN_SIZE);
  const draft = rest.slice(active.length, active.length + DRAFT_SIZE);

  if (activeMailboxes.length > 0 && finished.length > 0) {
    run({
      index: 1,
      name: "Startup internship outreach",
      gaps: [0, 4, 6],
      leads: finished,
      startedDaysAgo: (position) => 44 - position * 3,
      repliesAt: (position) => (position % 3 === 1 ? position % 2 : null),
    });
  }
  if (activeMailboxes.length > 0 && active.length > 0) {
    run({
      index: 2,
      name: "Summer role asks",
      gaps: [0, 4, 5],
      leads: active,
      startedDaysAgo: (position) => Math.max(0, 10 - position * 2),
      repliesAt: (position) => (position % 3 === 0 ? 0 : null),
    });
  }

  data.sequences.push(
    sequenceRow(3, "Alumni and referral chats", "draft", draft, 2),
  );
  addSteps(3, [0, 4]);

  // Everything but the two newest replies has been opened.
  const replies = data.events
    .filter((event) => event.type === "reply")
    .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
  if (replies[0]) addAssistant(data, replies[0].message_id);
  for (const reply of replies.slice(2)) {
    const threadId = data.messages.find(
      (message) => message.id === reply.message_id,
    )?.thread_id;
    if (threadId) data.threadReads[threadId] = now.toISOString();
  }

  return data;
}
