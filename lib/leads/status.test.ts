import { describe, expect, it } from "vitest";

import {
  deriveSendingStatus,
  pickLatestEnrollment,
  type EnrollmentRow,
  type EnrollmentStatus,
} from "./status";

function enrollment(
  id: string,
  status: EnrollmentStatus,
  createdAt: string,
): EnrollmentRow {
  return { id, status, created_at: createdAt };
}

describe("deriveSendingStatus", () => {
  it("returns not_enrolled when there is no enrollment", () => {
    expect(deriveSendingStatus(null)).toBe("not_enrolled");
  });

  it("passes every enrollment status through", () => {
    const cases: EnrollmentStatus[] = [
      "active",
      "replied",
      "bounced",
      "completed",
      "stopped",
    ];

    for (const status of cases) {
      expect(deriveSendingStatus(enrollment("e1", status, "2026-01-01T00:00:00Z"))).toBe(
        status,
      );
    }
  });
});

describe("pickLatestEnrollment", () => {
  it("returns null for no enrollments", () => {
    expect(pickLatestEnrollment([])).toBeNull();
  });

  it("picks the greatest created_at regardless of array order", () => {
    const older = enrollment("e1", "active", "2026-01-01T00:00:00Z");
    const newer = enrollment("e2", "stopped", "2026-02-01T00:00:00Z");

    expect(pickLatestEnrollment([older, newer])).toBe(newer);
    expect(pickLatestEnrollment([newer, older])).toBe(newer);
  });

  it("breaks a created_at tie by the greatest id", () => {
    const sameTime = "2026-03-01T12:00:00Z";
    const lower = enrollment("aaa", "active", sameTime);
    const higher = enrollment("zzz", "replied", sameTime);

    expect(pickLatestEnrollment([lower, higher])).toBe(higher);
    expect(pickLatestEnrollment([higher, lower])).toBe(higher);
  });

  it("treats an unparseable created_at as the oldest", () => {
    const broken = enrollment("e1", "active", "not-a-date");
    const valid = enrollment("e2", "active", "2026-01-01T00:00:00Z");

    expect(pickLatestEnrollment([broken, valid])).toBe(valid);
    expect(pickLatestEnrollment([valid, broken])).toBe(valid);
  });
});
