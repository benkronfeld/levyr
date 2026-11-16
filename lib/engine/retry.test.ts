import { describe, expect, it } from "vitest";

import { GmailApiError } from "@/lib/gmail/errors";
import {
  classifySendError,
  MAX_ATTEMPTS,
  retryDelaySeconds,
} from "./retry";

describe("MAX_ATTEMPTS", () => {
  it("allows three attempts including the first claim", () => {
    expect(MAX_ATTEMPTS).toBe(3);
  });
});

describe("retryDelaySeconds", () => {
  it("waits 60 seconds after the first attempt", () => {
    expect(retryDelaySeconds(1)).toBe(60);
  });

  it("treats a zero/negative count defensively as the first attempt", () => {
    expect(retryDelaySeconds(0)).toBe(60);
    expect(retryDelaySeconds(-1)).toBe(60);
  });

  it("waits 300 seconds after the second attempt", () => {
    expect(retryDelaySeconds(2)).toBe(300);
  });

  it("returns null once attempts are exhausted", () => {
    expect(retryDelaySeconds(3)).toBeNull();
    expect(retryDelaySeconds(4)).toBeNull();
  });
});

describe("classifySendError", () => {
  it("classifies an authError as auth", () => {
    const error = new GmailApiError("bad token", {
      status: 401,
      authError: true,
    });
    expect(classifySendError(error)).toBe("auth");
  });

  it("classifies an invalid_grant reason as auth", () => {
    const error = new GmailApiError("revoked", {
      status: 400,
      reason: "invalid_grant",
    });
    expect(classifySendError(error)).toBe("auth");
  });

  it("classifies a plain invalid-grant error as auth", () => {
    expect(classifySendError(new Error("invalid_grant"))).toBe("auth");
  });

  it("classifies a retryable 429 as retryable", () => {
    const error = new GmailApiError("rate limited", {
      status: 429,
      retryable: true,
    });
    expect(classifySendError(error)).toBe("retryable");
  });

  it("classifies a 5xx as ambiguous because Gmail may have accepted it", () => {
    const error = new GmailApiError("server error", {
      status: 503,
      retryable: true,
    });
    expect(classifySendError(error)).toBe("ambiguous");
  });

  it("classifies a network failure as ambiguous, never a blind retry", () => {
    const error = new GmailApiError("network error", { retryable: true });
    expect(classifySendError(error)).toBe("ambiguous");
  });

  it("classifies a 408 as ambiguous", () => {
    expect(
      classifySendError(new GmailApiError("timeout", { status: 408 })),
    ).toBe("ambiguous");
  });

  it("classifies 401 and permission 403 as auth", () => {
    expect(
      classifySendError(new GmailApiError("unauthorized", { status: 401 })),
    ).toBe("auth");
    expect(
      classifySendError(
        new GmailApiError("forbidden", {
          status: 403,
          reason: "insufficientPermissions",
        }),
      ),
    ).toBe("auth");
  });

  it("classifies a 403 rate limit as retryable", () => {
    expect(
      classifySendError(
        new GmailApiError("quota", {
          status: 403,
          reason: "userRateLimitExceeded",
        }),
      ),
    ).toBe("retryable");
    expect(
      classifySendError(
        new GmailApiError("daily cap", {
          status: 403,
          reason: "dailyLimitExceeded",
        }),
      ),
    ).toBe("retryable");
  });

  it("classifies a non-retryable 4xx as permanent", () => {
    expect(
      classifySendError(new GmailApiError("bad recipient", { status: 400 })),
    ).toBe("permanent");
    expect(
      classifySendError(new GmailApiError("unprocessable", { status: 422 })),
    ).toBe("permanent");
  });

  it("classifies an unexplained Gmail response as ambiguous", () => {
    expect(
      classifySendError(new GmailApiError("bad body", { status: 200 })),
    ).toBe("ambiguous");
    expect(
      classifySendError(new GmailApiError("unknown", { status: 0 })),
    ).toBe("ambiguous");
  });

  it("classifies non-Gmail errors and unknown values as ambiguous", () => {
    expect(classifySendError(new Error("boom"))).toBe("ambiguous");
    expect(classifySendError("network down")).toBe("ambiguous");
    expect(classifySendError(null)).toBe("ambiguous");
    expect(classifySendError(undefined)).toBe("ambiguous");
  });
});
