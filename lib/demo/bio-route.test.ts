import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/demo/mode", () => ({ isDemo: () => true }));
vi.mock("@/lib/demo/visitor", () => ({ visitorHash: () => "hash" }));
vi.mock("@/lib/demo/budget", () => ({ visitorId: async () => "visitor" }));
vi.mock("@/lib/demo/bio-service", () => ({ findDemoBio: vi.fn() }));
vi.mock("@/lib/demo/find-service", () => {
  class DemoFindError extends Error {
    constructor(readonly code: string) {
      super(code);
    }
  }
  return { DemoFindError, DEMO_FIND_STATUS: { demo_search_exhausted: 402 } };
});

import { POST } from "@/app/api/demo/bio/route";
import { findDemoBio } from "@/lib/demo/bio-service";
import { DemoFindError } from "@/lib/demo/find-service";

describe("POST /api/demo/bio", () => {
  it("says the limit is used up, not that search is unavailable", async () => {
    vi.mocked(findDemoBio).mockRejectedValue(
      new DemoFindError("demo_search_exhausted"),
    );

    const response = await POST(
      new Request("http://localhost/api/demo/bio", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "person",
          name: "Jane Doe",
          company: null,
          domain: null,
          find_email: false,
        }),
      }),
    );

    expect(response.status).toBe(402);
    await expect(response.text()).resolves.toContain("demo_search_exhausted");
  });
});
