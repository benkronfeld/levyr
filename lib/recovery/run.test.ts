import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/health/record", () => ({ recordAppError: vi.fn() }));
vi.mock("@/lib/supabase/recovery", () => ({ insertRecoveryAction: vi.fn() }));
vi.mock("@/lib/recovery/actions", () => ({
  reactivateEnrollment: vi.fn(),
  reconcileMessage: vi.fn(),
  requeueMessage: vi.fn(),
  rerunPoll: vi.fn(),
}));

import { requeueMessage, rerunPoll } from "@/lib/recovery/actions";
import { insertRecoveryAction } from "@/lib/supabase/recovery";

import { runRecovery } from "./run";

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("runRecovery", () => {
  it.each(["done", "refused"] as const)("audits a %s result", async (outcome) => {
    vi.mocked(requeueMessage).mockResolvedValue({ outcome, message: "m" });
    await expect(runRecovery({ action: "requeue_message", id: "x" })).resolves.toEqual({ outcome, message: "m" });
    expect(insertRecoveryAction).toHaveBeenCalledWith({ action: "requeue_message", targetId: "x", outcome, detail: "m" });
  });

  it("audits an error and rethrows", async () => {
    vi.mocked(rerunPoll).mockRejectedValue(new Error("db"));
    await expect(runRecovery({ action: "rerun_poll" })).rejects.toThrow("db");
    expect(insertRecoveryAction).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: "error", targetId: null }),
    );
  });

  it("returns the result when the audit write fails", async () => {
    vi.mocked(rerunPoll).mockResolvedValue({ outcome: "done", message: "m" });
    vi.mocked(insertRecoveryAction).mockRejectedValue(new Error("db"));
    await expect(runRecovery({ action: "rerun_poll" })).resolves.toMatchObject({ outcome: "done" });
  });
});
