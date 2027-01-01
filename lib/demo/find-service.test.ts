import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/ai/deepseek", () => ({
  generateJson: vi.fn(),
  isDeepseekConfigured: () => true,
}));
vi.mock("@/lib/providers/tavily", () => ({
  isTavilyConfigured: () => true,
  searchTavily: vi.fn(),
}));
vi.mock("./budget", () => ({
  reserveBudget: vi.fn(),
  settleBudget: vi.fn(),
  takeSearch: vi.fn(),
}));

import { generateJson } from "@/lib/ai/deepseek";
import { searchTavily } from "@/lib/providers/tavily";

import { reserveBudget, settleBudget } from "./budget";
import { findDemoLead } from "./find-service";
import { searchMeter } from "./search-meter";

const RESULT = {
  title: "Jane Doe - Engineer - Acme | LinkedIn",
  url: "https://www.linkedin.com/in/janedoe",
  content: "Jane Doe is an Engineer at Acme. Location: Boston, MA",
  score: 1,
};
const find = (identifier: string) =>
  findDemoLead({ inviteId: "v", fullName: "Jane Doe", identifier });

/** The meter as `searchTavily` leaves it when a search is refused. */
async function refuse(): Promise<never> {
  searchMeter.getStore()!.exhausted = true;
  throw new Error("refused");
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(reserveBudget).mockResolvedValue({
    status: "ok",
    charge_id: "c",
  });
});

describe("findDemoLead", () => {
  it("charges nothing when no paid call was made", async () => {
    vi.mocked(searchTavily).mockImplementation(refuse);

    await expect(find("acme.com")).rejects.toMatchObject({
      code: "demo_search_exhausted",
    });
    expect(settleBudget).toHaveBeenCalledWith("c", []);
  });

  it("keeps what it found when the profile search is refused", async () => {
    vi.mocked(searchTavily)
      .mockResolvedValueOnce({
        results: [{ ...RESULT, url: "https://acme.com/team" }],
      })
      .mockImplementationOnce(refuse);
    vi.mocked(generateJson).mockResolvedValue({
      company: "Acme",
      job_title: "Engineer",
      location: "Boston, MA",
      linkedin_url: null,
    });

    await expect(find("acme.com")).resolves.toMatchObject({
      company: "Acme",
      linkedin_url: null,
    });
  });

  it("falls back to the snippet when the profile read fails", async () => {
    vi.mocked(searchTavily).mockResolvedValue({ results: [RESULT] });
    vi.mocked(generateJson).mockRejectedValue(new Error("timeout"));

    await expect(find(RESULT.url)).resolves.toMatchObject({
      linkedin_url: RESULT.url,
    });
  });

  it.each(["acme.com", RESULT.url])(
    "returns the location in the one format for %s",
    async (identifier) => {
      const location = "Boston, Massachusetts, United States";
      vi.mocked(searchTavily).mockResolvedValue({
        results: [
          { ...RESULT, content: `${RESULT.content}. Location: ${location}` },
        ],
      });
      vi.mocked(generateJson).mockResolvedValue({
        company: "Acme",
        job_title: "Engineer",
        location,
        linkedin_url: null,
      });

      await expect(find(identifier)).resolves.toMatchObject({
        location: "Boston, MA",
      });
    },
  );
});
