/** A fictional profile, two mailboxes and the defaults. */

import type { SettingsData } from "../types";

const DAY_MS = 86_400_000;

export function settingsFixtures(now: Date): SettingsData {
  const ago = (days: number) =>
    new Date(now.getTime() - days * DAY_MS).toISOString();

  const mailbox = {
    status: "active" as const,
    history_id: null,
    next_send_not_before: null,
    token_issued_at: ago(2),
  };

  const document = {
    content_type: "application/pdf",
    size_bytes: 148_000,
  };

  return {
    profile: {
      full_name: "Seymour Leaver",
      photo: null,
      linkedin_url: "https://www.linkedin.com/in/seymour-leaver-example",
      instagram_url: null,
      github_url: "https://github.com/seymour-leaver-example",
      website_url: "https://example.com/",
    },
    documents: [
      {
        ...document,
        id: "6f1c2a4e-8b3d-4c5a-9e7f-1a2b3c4d5f01",
        file_name: "Seymour Leaver Resume.pdf",
        created_at: ago(12),
      },
      {
        ...document,
        id: "6f1c2a4e-8b3d-4c5a-9e7f-1a2b3c4d5f02",
        file_name: "Cover Letter - Software Internship.pdf",
        created_at: ago(5),
      },
    ],
    mailboxes: [
      {
        ...mailbox,
        id: "6f1c2a4e-8b3d-4c5a-9e7f-1a2b3c4d5e01",
        address: "seymour.lehigh@example.com",
        daily_cap: 50,
        signature: "<p>Seymour<br>Computer Science sophomore, Lehigh University</p>",
        created_at: ago(90),
      },
      {
        ...mailbox,
        id: "6f1c2a4e-8b3d-4c5a-9e7f-1a2b3c4d5e02",
        address: "seymour@example.com",
        daily_cap: 25,
        signature: null,
        created_at: ago(30),
      },
    ],
    settings: {
      id: 1,
      default_daily_cap: 50,
      timezone: "America/New_York",
      min_gap_seconds: 120,
      max_gap_seconds: 300,
      default_window_days: [1, 2, 3, 4, 5],
      default_window_start: "09:00:00",
      default_window_end: "17:00:00",
    },
  };
}
