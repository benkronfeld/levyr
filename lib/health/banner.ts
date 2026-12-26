/** The app-shell warning lines. Pure and client-safe. */

import type { HealthReport } from "./types";

const JOB_LABEL = { tick: "Sending", poll: "Reply checking" } as const;

export function bannerMessages(report: HealthReport): string[] {
  const messages: string[] = [];
  for (const job of report.jobs) {
    if (job.state === "warning" || job.state === "alert") {
      messages.push(`${JOB_LABEL[job.job]} has stopped running.`);
    }
  }
  if (report.mailboxes.some((mailbox) => mailbox.status === "paused")) {
    messages.push("A mailbox is paused.");
  }
  if (report.findings.length > 0) messages.push("A safety check failed.");
  return messages;
}
