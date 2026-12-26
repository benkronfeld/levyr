import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: vi.fn() }));

import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  argsOf,
  createRecorder,
  type Answer,
  type RecordedQuery,
} from "@/lib/testing/query-recorder";

import { createSequence, loadAudienceSignals } from "./sequences";

function fake(respond: (query: RecordedQuery) => Answer) {
  const recorder = createRecorder(respond);
  vi.mocked(supabaseAdmin).mockReturnValue(
    recorder.client as unknown as ReturnType<typeof supabaseAdmin>,
  );
  return recorder;
}

beforeEach(() => {
  vi.clearAllMocks();
});

const input = {
  name: "Renamed",
  mailbox_id: null,
  window_days: [1],
  window_start: "09:00",
  window_end: "17:00",
  timezone: "UTC",
  audience_lead_ids: ["lead-1"],
  client_token: "token-1",
};

describe("createSequence retry", () => {
  it("applies the retried name and audience to the existing draft", async () => {
    const { queries } = fake((query) => {
      if (argsOf(query, "insert").length > 0) {
        return { error: { code: "23505", message: "duplicate" } };
      }
      if (argsOf(query, "update").length > 0) {
        return { data: { id: "seq-1", name: "Renamed" } };
      }
      return { data: { id: "seq-1", name: "Old", status: "draft" } };
    });

    await expect(createSequence(input)).resolves.toMatchObject({
      name: "Renamed",
    });
    const update = queries.find((q) => argsOf(q, "update").length > 0)!;
    expect(argsOf(update, "update")[0][0]).toEqual({
      name: "Renamed",
      audience_lead_ids: ["lead-1"],
    });
  });

  it("returns a launched sequence unchanged", async () => {
    fake((query) =>
      argsOf(query, "insert").length > 0
        ? { error: { code: "23505", message: "duplicate" } }
        : { data: { id: "seq-1", name: "Old", status: "active" } },
    );

    await expect(createSequence(input)).resolves.toMatchObject({
      name: "Old",
    });
  });
});

describe("loadAudienceSignals", () => {
  it("keeps an address blocked after its sequence is deleted", async () => {
    fake((query) => ({
      data:
        query.table === "bounced_addresses"
          ? [{ email: "Gone@Example.com" }]
          : [],
    }));

    const signals = await loadAudienceSignals(["lead-1"], new Date());

    expect([...signals.bouncedEmails]).toEqual(["gone@example.com"]);
  });
});
