/** Two fictional mailboxes and the defaults. */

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

  return {
    mailboxes: [
      {
        ...mailbox,
        id: "6f1c2a4e-8b3d-4c5a-9e7f-1a2b3c4d5e01",
        address: "ben.kronfeld@example.com",
        daily_cap: 50,
        signature: "<p>Ben Kronfeld<br>Computer Science sophomore, Lehigh University</p>",
        created_at: ago(90),
      },
      {
        ...mailbox,
        id: "6f1c2a4e-8b3d-4c5a-9e7f-1a2b3c4d5e02",
        address: "ben@example.com",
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
