import { describe, expect, it } from "vitest";

import { parseLinkedInUrl } from "./linkedin";

describe("parseLinkedInUrl", () => {
  it("accepts profile URLs and canonicalizes them", () => {
    expect(parseLinkedInUrl("linkedin.com/in/jane-doe", "profile")).toEqual({
      kind: "profile",
      url: "https://www.linkedin.com/in/jane-doe",
    });

    expect(
      parseLinkedInUrl(
        "https://uk.linkedin.com/in/jane-doe?utm_source=x#section",
        "profile",
      ),
    ).toEqual({
      kind: "profile",
      url: "https://www.linkedin.com/in/jane-doe",
    });
  });

  it("accepts company URLs for the company importer", () => {
    expect(
      parseLinkedInUrl("https://www.linkedin.com/company/acme/", "company"),
    ).toEqual({
      kind: "company",
      url: "https://www.linkedin.com/company/acme",
    });
  });

  it("flags the wrong kind", () => {
    expect(parseLinkedInUrl("linkedin.com/company/acme", "profile")).toEqual({
      kind: "wrong_kind",
      url: "https://www.linkedin.com/company/acme",
    });

    expect(parseLinkedInUrl("linkedin.com/school/mit", "profile").kind).toBe(
      "wrong_kind",
    );
  });

  it("rejects non-LinkedIn hosts, including lookalikes", () => {
    expect(parseLinkedInUrl("https://example.com/in/jane", "profile").kind).toBe(
      "not_linkedin",
    );
    expect(
      parseLinkedInUrl("https://evil-linkedin.com/in/jane", "profile").kind,
    ).toBe("not_linkedin");
  });

  it("rejects unusable input", () => {
    expect(parseLinkedInUrl("", "profile").kind).toBe("invalid");
    expect(parseLinkedInUrl("linkedin.com/in/", "profile").kind).toBe("invalid");
    expect(parseLinkedInUrl("linkedin.com", "profile").kind).toBe("wrong_kind");
    expect(
      parseLinkedInUrl("linkedin.com/in/jane doe", "profile").kind,
    ).toBe("invalid");
  });

  it("accepts an accented slug", () => {
    expect(parseLinkedInUrl("linkedin.com/in/josé-núñez", "profile")).toEqual({
      kind: "profile",
      url: "https://www.linkedin.com/in/jos%C3%A9-n%C3%BA%C3%B1ez",
    });
  });
});
