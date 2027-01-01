import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/usage/record", () => ({ recordUsage: vi.fn() }));

import { recordUsage } from "@/lib/usage/record";

import { parseWondevPerson, wondevEmailFinder } from "./wondev";
import { parseCompanyData } from "./wondev-company";

const person = {
  name: "Jane Doe",
  title: "Head of Design",
  company: "Acme",
  company_domain: "acme.com",
  linkedin_url: "https://www.linkedin.com/in/janedoe",
  location: "Boston, Massachusetts, United States",
};

function answer(
  email: { email: string; status: string } | null,
  extra: Record<string, unknown> = {},
) {
  return {
    data: { person, email },
    status: "ready",
    retry_after_seconds: null,
    usage: { cost: email === null ? 0.02 : 0.05 },
    ...extra,
  };
}

const processing = answer(null, {
  status: "processing",
  retry_after_seconds: 60,
});
const verified = answer({ email: "Jane@Acme.com", status: "verified" });

const fetchMock = vi.fn();
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
const sent = (call = 0) =>
  JSON.parse(fetchMock.mock.calls[call]![1].body as string);

beforeEach(() => {
  vi.stubEnv("WONDEV_API_KEY", "won_test_key");
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("parseWondevPerson", () => {
  it("reads the email and the person's role", () => {
    expect(parseWondevPerson(verified)).toEqual({
      email: "jane@acme.com",
      status: "valid",
      domain: "acme.com",
      fullName: "Jane Doe",
      position: "Head of Design",
      company: "Acme",
      location: "Boston, Massachusetts, United States",
      linkedinUrl: expect.stringContaining("linkedin.com/in/janedoe"),
    });
  });

  it("maps a domain that accepts everything to accept_all", () => {
    expect(
      parseWondevPerson(answer({ email: "jane@acme.com", status: "risky" }))
        .status,
    ).toBe("accept_all");
  });

  it("tolerates an empty answer", () => {
    expect(parseWondevPerson({})).toMatchObject({
      email: null,
      status: "unknown",
      domain: null,
      position: null,
    });
  });
});

describe("wondevEmailFinder", () => {
  // First: a key once read is remembered.
  it("sends nothing without a key", async () => {
    vi.stubEnv("WONDEV_API_KEY", "");
    await expect(
      wondevEmailFinder.find({ fullName: "Jane Doe", domain: "acme.com" }),
    ).rejects.toMatchObject({ kind: "auth" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks by name and domain, and records what was charged", async () => {
    fetchMock.mockResolvedValue(reply(verified));
    const found = await wondevEmailFinder.find({
      fullName: "Dr. Jane Doe",
      domain: "Acme.com",
    });
    expect(found.email).toBe("jane@acme.com");
    expect(sent()).toEqual({
      first_name: "Jane",
      last_name: "Doe",
      domain: "acme.com",
      include: ["email"],
      min_email_status: "risky",
    });
    expect(recordUsage).toHaveBeenCalledWith({
      provider: "wondev",
      outcome: "ok",
      costUsd: 0.05,
    });
  });

  it("asks by the profile link when there is no domain", async () => {
    fetchMock.mockResolvedValue(reply(verified));
    await wondevEmailFinder.find({
      fullName: "Jane Doe",
      linkedinHandle: "janedoe",
    });
    expect(sent().linkedin_url).toBe("https://www.linkedin.com/in/janedoe");
  });

  it("asks again while the email is still being searched for", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(reply(processing))
      .mockResolvedValueOnce(reply(verified));
    const finding = wondevEmailFinder.find({
      fullName: "Jane Doe",
      domain: "acme.com",
    });
    await vi.advanceTimersByTimeAsync(60_000);
    expect((await finding).email).toBe("jane@acme.com");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not wait past the time it was given", async () => {
    fetchMock.mockResolvedValue(reply(processing));
    const found = await wondevEmailFinder.find({
      fullName: "Jane Doe",
      domain: "acme.com",
      timeoutMs: 30_000,
    });
    expect(found).toMatchObject({ email: null, position: "Head of Design" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("names an empty balance", async () => {
    fetchMock.mockResolvedValue(
      reply({ error: { code: "insufficient_balance" } }, 402),
    );
    await expect(
      wondevEmailFinder.find({ fullName: "Jane Doe", domain: "acme.com" }),
    ).rejects.toMatchObject({
      kind: "insufficient_funds",
      detail: "insufficient_balance",
    });
  });
});

describe("parseCompanyData", () => {
  const company = {
    name: "Acme",
    domain: "acme.com",
    industry: "Financial Services",
    employees: "5001-10000",
    location: "Boston, Massachusetts, United States",
    linkedin_url: "https://www.linkedin.com/company/acme",
  };
  const body = { data: { company } };

  it("labels name, size, headquarters, industry and LinkedIn page", () => {
    expect(parseCompanyData(body, { domain: "acme.com" })).toEqual({
      name: "Acme",
      domain: "acme.com",
      industry: "Financial Services",
      size: "5,001-10,000",
      location: "Boston, Massachusetts, United States",
      linkedin_url: expect.stringContaining("linkedin.com/company/acme"),
    });
  });

  it("gives the domain a LinkedIn page states", () => {
    const page = company.linkedin_url;
    expect(parseCompanyData(body, { linkedin_url: page })?.domain).toBe(
      "acme.com",
    );
    expect(
      parseCompanyData(body, { linkedin_url: `${page}-labs` }),
    ).toBeNull();
  });

  it("keeps a page named with punctuation, and drops a bare country", () => {
    const found = parseCompanyData(
      {
        data: {
          company: {
            ...company,
            location: "New York United States",
            linkedin_url: "https://www.linkedin.com/company/nardello-%26-co-",
          },
        },
      },
      { domain: "acme.com" },
    );
    expect(found?.location).toBe("New York");
    expect(found?.linkedin_url).toContain("nardello-%26-co-");
  });

  it("refuses another company's record", () => {
    expect(parseCompanyData(body, { domain: "acme.io" })).toBeNull();
  });

  it("is blank when no company was found", () => {
    expect(
      parseCompanyData({ data: { company: null } }, { domain: "acme.com" }),
    ).toBeNull();
  });
});
