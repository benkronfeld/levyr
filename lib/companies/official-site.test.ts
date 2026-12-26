import { describe, expect, it } from "vitest";

import { pickOfficialSite, websiteMatchesName } from "./official-site";

const results = (...urls: string[]) => urls.map((url) => ({ title: "", url }));

describe("pickOfficialSite", () => {
  it("takes the domain that spells the name", () => {
    expect(
      pickOfficialSite(
        "JPMorganChase",
        results(
          "https://en.wikipedia.org/wiki/JPMorgan_Chase",
          "https://www.jpmorganchase.com/about",
        ),
      ),
    ).toBe("https://jpmorganchase.com");
    expect(
      pickOfficialSite("Acme Labs, Inc.", results("https://careers.acmelabs.com/x")),
    ).toBe("https://acmelabs.com");
    expect(pickOfficialSite("Google", results("https://about.google.com"))).toBe(
      "https://google.com",
    );
  });

  it("prefers .com over its country forms", () => {
    expect(
      pickOfficialSite(
        "Acme",
        results("https://acme.co.uk", "https://acme.com"),
      ),
    ).toBe("https://acme.com");
  });

  it("returns null when unsure", () => {
    for (const [name, url] of [
      ["Acme Labs", "https://acme.io"],
      ["Acme", "https://acmebank.com"],
      ["International Business Machines", "https://ibm.com"],
      ["Acme", "https://news.example.com/acme"],
      [" ", "https://acme.com"],
    ]) {
      expect(pickOfficialSite(name, results(url))).toBeNull();
    }
    expect(
      pickOfficialSite("Acme", results("https://acme.io", "https://acme.com")),
    ).toBeNull();
  });
});

describe("websiteMatchesName", () => {
  it("judges one website by the same standard", () => {
    expect(websiteMatchesName("Acme, Inc.", "https://mail.acme.com")).toBe(true);
    expect(websiteMatchesName("The Acme Company", "acme.com")).toBe(true);
    expect(websiteMatchesName("Character.ai", "https://character.ai")).toBe(true);
    expect(websiteMatchesName("Acme", "https://acme.wordpress.com")).toBe(false);
    expect(websiteMatchesName("Acme", "not a url")).toBe(false);
  });
});
