import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/finder/service", () => ({
  lookupEmailCached: vi.fn(),
  hasDisplayableEmail: (lookup: { email: string | null }) =>
    lookup.email !== null,
}));
vi.mock("./employer-domain", () => ({ linkedInCompanyDomain: vi.fn() }));
vi.mock("./work-email", () => ({
  savedDomain: vi.fn(),
  companyDomain: vi.fn(),
}));

import { lookupEmailCached } from "@/lib/finder/service";

import { findEmployerEmail } from "./employer-email";
import { savedDomain } from "./work-email";

const input = {
  fullName: "Jane Doe",
  company: "OldCo",
  knownDomain: "oldco.com",
  linkedinUrl: "https://www.linkedin.com/in/jane-doe",
};
const miss = { email: null, status: "unknown" as const };

afterEach(() => vi.clearAllMocks());

describe("findEmployerEmail after a move", () => {
  it("searches the new employer, never the former one", async () => {
    vi.mocked(lookupEmailCached).mockResolvedValue({
      ...miss,
      domain: "newco.com",
      company: "NewCo",
    });
    vi.mocked(savedDomain).mockResolvedValue("newco.io");

    await findEmployerEmail(input);

    expect(savedDomain).toHaveBeenCalledWith("NewCo");
    const domains = vi.mocked(lookupEmailCached).mock.calls.map(
      ([asked]) => asked.domain,
    );
    expect(domains).not.toContain("oldco.com");
  });

  it("stops when the new employer is not named", async () => {
    vi.mocked(lookupEmailCached).mockResolvedValue({
      ...miss,
      domain: "newco.com",
    });

    const answer = await findEmployerEmail(input);

    expect(answer.lookup?.email).toBeNull();
    expect(lookupEmailCached).toHaveBeenCalledTimes(1);
  });
});
