import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/found-emails", () => ({
  findFoundEmail: vi.fn(async () => null),
  insertFoundEmail: vi.fn(),
}));
const find = vi.hoisted(() => vi.fn());
vi.mock("./provider", () => ({
  emailFinderProvider: () => ({ name: "generect", find }),
}));

import { withRequestDeadline } from "./deadline";
import { lookupEmailCached } from "./service";

const WHO = { fullName: "Jane Doe", domain: "acme.com" };

beforeEach(() => {
  find.mockReset();
  find.mockResolvedValue({ email: null, status: "unknown", domain: null });
});

describe("a request's deadline", () => {
  it("asks a miss only once", async () => {
    await withRequestDeadline(async () => {
      await lookupEmailCached(WHO);
      await lookupEmailCached(WHO);
    });
    expect(find).toHaveBeenCalledTimes(1);
  });

  it("shortens a lookup, and skips it when there is no time left", async () => {
    await withRequestDeadline(() => lookupEmailCached(WHO), 100_000);
    expect(find.mock.calls[0]![0].timeoutMs).toBeLessThanOrEqual(30_000);

    find.mockClear();
    await withRequestDeadline(() => lookupEmailCached(WHO), 60_000);
    expect(find).not.toHaveBeenCalled();
  });
});
