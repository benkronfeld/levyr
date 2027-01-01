import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findCompanyData: vi.fn(),
  generateJson: vi.fn(),
  searchTavily: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/ai/engine", () => ({
  generateJson: mocks.generateJson,
  isAiConfigured: () => true,
}));
vi.mock("@/lib/finder/wondev-company", () => ({
  findCompanyData: mocks.findCompanyData,
}));
vi.mock("@/lib/providers/tavily", () => ({
  isTavilyConfigured: () => true,
  searchTavily: mocks.searchTavily,
}));
vi.mock("@/lib/supabase/companies", () => ({
  getCompany: vi.fn(),
  updateCompany: vi.fn(),
}));

import { findCompanyFacts } from "./enrich";

const facts = () =>
  findCompanyFacts({
    name: "Acme",
    website: "https://acme.com",
    skipSize: true,
    skipLinkedIn: true,
  });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.findCompanyData.mockResolvedValue(null);
  mocks.searchTavily.mockResolvedValue({
    results: [
      {
        title: "Acme",
        url: "https://acme.com",
        content: "Acme is based in Toronto, Ontario, Canada.",
        score: 0.9,
      },
    ],
  });
  mocks.generateJson.mockResolvedValue({
    website: null,
    location: "Toronto, Ontario, Canada",
    industry: "Robotics",
    size: null,
  });
});

describe("findCompanyFacts location", () => {
  it("formats the grounded web reading", async () => {
    expect((await facts()).location).toBe("Toronto, Canada");
  });

  it("formats the finder record's location", async () => {
    mocks.findCompanyData.mockResolvedValue({
      location: "New York, New York, United States",
    });
    expect((await facts()).location).toBe("New York, NY");
  });

  it("formats what the second search fills in", async () => {
    mocks.generateJson.mockResolvedValueOnce({
      website: null,
      location: null,
      industry: null,
      size: null,
    });
    expect((await facts()).location).toBe("Toronto, Canada");
  });
});
